import { randomBytes } from 'node:crypto'
import { desc, sql } from 'drizzle-orm'
import { getDb } from '@/db'
import { platformSyncDiscoveryHistory } from '@/db/platform_sync_history_schema'
import type {
  PlatformSyncDiscoveryResponse,
  PlatformSyncFinding,
} from './adminService'

// Histórico de runs de discovery dry-run. Antes era um array in-memory; agora
// segue o padrão dos demais stores (interface + InMemory + Mysql) para ser
// durável no Cloud SQL HML quando DATABASE_URL está presente. A retenção
// (MAX_HISTORY) vale para ambos os backends.

const MAX_HISTORY = 20

export type DiscoveryDurability = 'in_memory_only' | 'cloud_sql'

export type PlatformSyncDiscoveryAuditEntry = {
  id: string
  createdAt: string
  actorId: string
  requestId: string
  mode: 'dry_run'
  dryRun: true
  writable: false
  durability: DiscoveryDurability
  highestSeverity: PlatformSyncFinding['severity'] | 'none'
  summary: PlatformSyncDiscoveryResponse['summary']
}

export type PlatformSyncDiscoveryHistoryResponse = {
  durability: DiscoveryDurability
  retention: { maxEntries: number }
  items: PlatformSyncDiscoveryAuditEntry[]
}

type RecordDiscoveryRunInput = {
  actorId: string
  requestId: string
  payload: PlatformSyncDiscoveryResponse
}

/** Núcleo persistido (sem os campos constantes mode/dryRun/writable/durability). */
type AuditCore = {
  id: string
  createdAt: string
  actorId: string
  requestId: string
  highestSeverity: PlatformSyncDiscoveryAuditEntry['highestSeverity']
  summary: PlatformSyncDiscoveryResponse['summary']
}

interface PlatformSyncAuditStore {
  readonly durability: DiscoveryDurability
  ensureSchema(): Promise<{ created: boolean }>
  record(core: AuditCore): Promise<void>
  /** Mais recente primeiro, limitado por `min(limit, MAX_HISTORY)`. */
  list(limit: number): Promise<AuditCore[]>
}

class InMemoryPlatformSyncAuditStore implements PlatformSyncAuditStore {
  readonly durability = 'in_memory_only' as const
  private readonly entries: AuditCore[] = []

  async ensureSchema(): Promise<{ created: boolean }> {
    return { created: false }
  }

  async record(core: AuditCore): Promise<void> {
    this.entries.unshift(core)
    if (this.entries.length > MAX_HISTORY) this.entries.length = MAX_HISTORY
  }

  async list(limit: number): Promise<AuditCore[]> {
    return this.entries.slice(0, limit).map((entry) => ({ ...entry, summary: { ...entry.summary } }))
  }
}

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/dasa_platform_sync_discovery_history/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

class MysqlPlatformSyncAuditStore implements PlatformSyncAuditStore {
  readonly durability = 'cloud_sql' as const

  async ensureSchema(): Promise<{ created: boolean }> {
    await getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_platform_sync_discovery_history (
        seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        entry_id VARCHAR(64) NOT NULL,
        created_at VARCHAR(32) NOT NULL,
        actor_id VARCHAR(190) NOT NULL,
        request_id VARCHAR(190) NOT NULL,
        highest_severity VARCHAR(16) NOT NULL,
        summary JSON NOT NULL
      )
    `)
    return { created: true }
  }

  async record(core: AuditCore): Promise<void> {
    const db = getDb()
    await db.insert(platformSyncDiscoveryHistory).values({
      entryId: core.id,
      createdAt: core.createdAt,
      actorId: core.actorId,
      requestId: core.requestId,
      highestSeverity: core.highestSeverity,
      summary: core.summary,
    })
    // Poda: mantém só os MAX_HISTORY mais recentes (processo long-running).
    // COALESCE protege a tabela vazia/pequena (MAX(seq) NULL → 0 → nada a podar).
    await db.execute(sql`
      DELETE FROM dasa_platform_sync_discovery_history
      WHERE seq <= (
        SELECT s FROM (
          SELECT COALESCE(MAX(seq), 0) - ${MAX_HISTORY} AS s FROM dasa_platform_sync_discovery_history
        ) t
      )
    `)
  }

  async list(limit: number): Promise<AuditCore[]> {
    try {
      const rows = await getDb()
        .select()
        .from(platformSyncDiscoveryHistory)
        .orderBy(desc(platformSyncDiscoveryHistory.seq))
        .limit(limit)
      return rows.map((row) => ({
        id: row.entryId,
        createdAt: row.createdAt,
        actorId: row.actorId,
        requestId: row.requestId,
        highestSeverity: row.highestSeverity as AuditCore['highestSeverity'],
        summary: row.summary as PlatformSyncDiscoveryResponse['summary'],
      }))
    } catch (err) {
      if (isMissingTable(err)) return []
      throw err
    }
  }
}

let testStore: PlatformSyncAuditStore | null = null

function getStore(): PlatformSyncAuditStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlPlatformSyncAuditStore()
  testStore = new InMemoryPlatformSyncAuditStore()
  return testStore
}

function highestSeverity(
  actions: PlatformSyncDiscoveryResponse['plannedActions'] | undefined,
): PlatformSyncDiscoveryAuditEntry['highestSeverity'] {
  if (!actions || actions.length === 0) return 'none'
  if (actions.some((action) => action.severity === 'high')) return 'high'
  if (actions.some((action) => action.severity === 'medium')) return 'medium'
  return 'low'
}

export async function recordPlatformSyncDiscoveryRun(
  input: RecordDiscoveryRunInput,
): Promise<PlatformSyncDiscoveryAuditEntry> {
  const store = getStore()
  await store.ensureSchema()
  const core: AuditCore = {
    id: `psync-${Date.now()}-${randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
    actorId: input.actorId,
    requestId: input.requestId,
    highestSeverity: highestSeverity(input.payload.plannedActions),
    summary: { ...input.payload.summary },
  }
  await store.record(core)
  return { ...core, mode: 'dry_run', dryRun: true, writable: false, durability: store.durability }
}

export async function listPlatformSyncDiscoveryHistory(
  options: { limit?: number } = {},
): Promise<PlatformSyncDiscoveryHistoryResponse> {
  const store = getStore()
  const limit = Math.min(
    Math.max(Number.isFinite(options.limit ?? 10) ? Math.trunc(options.limit ?? 10) : 10, 1),
    MAX_HISTORY,
  )
  const cores = await store.list(limit)
  return {
    durability: store.durability,
    retention: { maxEntries: MAX_HISTORY },
    items: cores.map((core) => ({
      ...core,
      mode: 'dry_run',
      dryRun: true,
      writable: false,
      durability: store.durability,
      summary: { ...core.summary },
    })),
  }
}

export function __resetPlatformSyncAuditStoreForTests(): void {
  testStore = new InMemoryPlatformSyncAuditStore()
}
