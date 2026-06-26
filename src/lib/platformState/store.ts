import { eq, sql } from 'drizzle-orm'
import { getDb } from '@/db'
import { platformState } from '@/db/platform_state_schema'

// Store de estado genérico (key-value) — análogo Node-owned das STATE keys do
// portal. Segue o padrão dos demais stores: interface + InMemory + Mysql +
// ensureSchema idempotente + __setForTests.

export interface PlatformStateStore {
  ensureSchema(): Promise<{ created: boolean }>
  get<T>(key: string): Promise<T | null>
  set<T>(key: string, value: T): Promise<void>
}

type Clock = () => number
const defaultClock: Clock = () => Math.floor(Date.now() / 1000)

export class InMemoryPlatformStateStore implements PlatformStateStore {
  private readonly map = new Map<string, unknown>()

  async ensureSchema(): Promise<{ created: boolean }> {
    return { created: false }
  }

  async get<T>(key: string): Promise<T | null> {
    return this.map.has(key) ? (this.map.get(key) as T) : null
  }

  async set<T>(key: string, value: T): Promise<void> {
    // Clona via JSON para o store em memória não compartilhar referência (paridade
    // com a serialização do backend durável).
    this.map.set(key, JSON.parse(JSON.stringify(value ?? null)))
  }
}

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/dasa_platform_state/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

export class MysqlPlatformStateStore implements PlatformStateStore {
  private readonly now: Clock

  constructor(opts: { now?: Clock } = {}) {
    this.now = opts.now ?? defaultClock
  }

  async ensureSchema(): Promise<{ created: boolean }> {
    await getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS dasa_platform_state (
        state_key VARCHAR(190) NOT NULL PRIMARY KEY,
        value JSON NULL,
        updated_at INT UNSIGNED NOT NULL
      )
    `)
    return { created: true }
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const rows = await getDb()
        .select()
        .from(platformState)
        .where(eq(platformState.stateKey, key))
        .limit(1)
      const row = rows[0]
      if (!row) return null
      return (row.value as T) ?? null
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    const updatedAt = this.now()
    await getDb()
      .insert(platformState)
      .values({ stateKey: key, value: value ?? null, updatedAt })
      .onDuplicateKeyUpdate({ set: { value: value ?? null, updatedAt } })
  }
}

let testStore: PlatformStateStore | null = null

export function getPlatformStateStore(): PlatformStateStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlPlatformStateStore()
  return new InMemoryPlatformStateStore()
}

export function __setPlatformStateStoreForTests(store: PlatformStateStore | null): void {
  testStore = store
}
