import { eq } from 'drizzle-orm'
import { sql } from 'drizzle-orm'
import { getDb } from '@/db'
import { platformOperationSnapshot } from '@/db/platform_operation_snapshot_schema'
import { stableChecksum } from './store'

// Snapshot de operações por API + helpers de diff de versão. Calcula, por slug,
// o conjunto de fingerprints de operações (chave estável + checksum do conteúdo)
// e compara com o snapshot anterior para derivar added/removed/changed. Segue o
// padrão do platformAudit/store: interface + InMemory + Mysql + ensureSchema.

export type OperationFingerprint = { key: string; checksum: string }

export type OperationSnapshotInput = {
  slug: string
  version: string
  checksum: string
  operations: OperationFingerprint[]
}
export type OperationSnapshotRecord = OperationSnapshotInput & { updatedAt: number }

type OperationLike = {
  method?: unknown
  path?: unknown
  operationId?: unknown
  // O fingerprint usa o objeto inteiro no checksum, então campos extras da
  // operação (deprecated, parameters, responses, …) são parte da identidade.
  [key: string]: unknown
}

/** Chave estável de uma operação: operationId, ou `METHOD path` como fallback. */
function operationKey(op: OperationLike): string {
  const operationId = typeof op.operationId === 'string' ? op.operationId.trim() : ''
  if (operationId) return operationId
  const method = typeof op.method === 'string' ? op.method.toUpperCase() : 'GET'
  const path = typeof op.path === 'string' ? op.path : ''
  return `${method} ${path}`.trim()
}

/** Constrói os fingerprints (chave + checksum do conteúdo), ordenados por chave. */
export function fingerprintOperations(operations: readonly OperationLike[]): OperationFingerprint[] {
  return operations
    .map((op) => ({ key: operationKey(op), checksum: stableChecksum(op) }))
    .sort((a, b) => a.key.localeCompare(b.key))
}

/** Checksum do conjunto de operações, independente da ordem. */
export function operationSetChecksum(fingerprints: readonly OperationFingerprint[]): string {
  const sorted = [...fingerprints].sort((a, b) => a.key.localeCompare(b.key))
  return stableChecksum(sorted.map((f) => [f.key, f.checksum]))
}

export type OperationDiff = { added: string[]; removed: string[]; changed: string[] }

/** Diff entre dois conjuntos de fingerprints: novos, removidos e alterados. */
export function diffOperationFingerprints(
  prev: readonly OperationFingerprint[],
  curr: readonly OperationFingerprint[],
): OperationDiff {
  const prevMap = new Map(prev.map((f) => [f.key, f.checksum]))
  const currMap = new Map(curr.map((f) => [f.key, f.checksum]))
  const added: string[] = []
  const changed: string[] = []
  for (const [key, checksum] of currMap) {
    if (!prevMap.has(key)) added.push(key)
    else if (prevMap.get(key) !== checksum) changed.push(key)
  }
  const removed: string[] = []
  for (const key of prevMap.keys()) {
    if (!currMap.has(key)) removed.push(key)
  }
  return { added: added.sort(), removed: removed.sort(), changed: changed.sort() }
}

export interface OperationSnapshotStore {
  ensureSchema(): Promise<{ created: boolean }>
  getOperationSnapshot(slug: string): Promise<OperationSnapshotRecord | null>
  saveOperationSnapshot(input: OperationSnapshotInput): Promise<OperationSnapshotRecord>
}

type Clock = () => number
const defaultClock: Clock = () => Math.floor(Date.now() / 1000)

export class InMemoryOperationSnapshotStore implements OperationSnapshotStore {
  private readonly snapshots = new Map<string, OperationSnapshotRecord>()
  private readonly now: Clock

  constructor(opts: { now?: Clock } = {}) {
    this.now = opts.now ?? defaultClock
  }

  async ensureSchema(): Promise<{ created: boolean }> {
    return { created: false }
  }

  async getOperationSnapshot(slug: string): Promise<OperationSnapshotRecord | null> {
    return this.snapshots.get(slug) ?? null
  }

  async saveOperationSnapshot(input: OperationSnapshotInput): Promise<OperationSnapshotRecord> {
    const record: OperationSnapshotRecord = { ...input, updatedAt: this.now() }
    this.snapshots.set(input.slug, record)
    return record
  }
}

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/dasa_platform_operation_snapshot/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

export class MysqlOperationSnapshotStore implements OperationSnapshotStore {
  private readonly now: Clock

  constructor(opts: { now?: Clock } = {}) {
    this.now = opts.now ?? defaultClock
  }

  async ensureSchema(): Promise<{ created: boolean }> {
    await getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_platform_operation_snapshot (
        slug VARCHAR(190) NOT NULL PRIMARY KEY,
        version VARCHAR(64) NOT NULL,
        checksum VARCHAR(64) NOT NULL,
        operations JSON NOT NULL,
        updated_at INT UNSIGNED NOT NULL
      )
    `)
    return { created: true }
  }

  async getOperationSnapshot(slug: string): Promise<OperationSnapshotRecord | null> {
    try {
      const rows = await getDb()
        .select()
        .from(platformOperationSnapshot)
        .where(eq(platformOperationSnapshot.slug, slug))
        .limit(1)
      const row = rows[0]
      if (!row) return null
      return {
        slug: row.slug,
        version: row.version,
        checksum: row.checksum,
        operations: (row.operations as OperationFingerprint[]) ?? [],
        updatedAt: row.updatedAt,
      }
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async saveOperationSnapshot(input: OperationSnapshotInput): Promise<OperationSnapshotRecord> {
    const updatedAt = this.now()
    await getDb()
      .insert(platformOperationSnapshot)
      .values({
        slug: input.slug,
        version: input.version,
        checksum: input.checksum,
        operations: input.operations,
        updatedAt,
      })
      .onDuplicateKeyUpdate({
        set: {
          version: input.version,
          checksum: input.checksum,
          operations: input.operations,
          updatedAt,
        },
      })
    return { ...input, updatedAt }
  }
}

let testStore: OperationSnapshotStore | null = null

export function getOperationSnapshotStore(): OperationSnapshotStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlOperationSnapshotStore()
  return new InMemoryOperationSnapshotStore()
}

export function __setOperationSnapshotStoreForTests(store: OperationSnapshotStore | null): void {
  testStore = store
}
