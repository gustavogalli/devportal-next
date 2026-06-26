import { sql } from 'drizzle-orm'
import { getDb } from '@/db'
import { partnerAccessConfigTable } from '@/db/partner_access_schema'
import type { PartnerAccessConfig } from './config'

// Store durável da matriz de acesso de parceiros. Espelha o padrão dos demais
// stores: interface + impl in-memory (teste/degradação) + impl MySQL. A
// validação de shape acontece em `config.ts` antes de chamar `save` aqui.

const SINGLETON_ID = 1

export interface PartnerAccessStore {
  ensureSchema(): Promise<void>
  /** Config persistida, ou null se nunca salva (cai no default/env). */
  load(): Promise<PartnerAccessConfig | null>
  save(config: PartnerAccessConfig, actorId: string): Promise<void>
}

export class InMemoryPartnerAccessStore implements PartnerAccessStore {
  private current: PartnerAccessConfig | null = null

  async ensureSchema(): Promise<void> {}

  async load(): Promise<PartnerAccessConfig | null> {
    return this.current ? structuredClone(this.current) : null
  }

  async save(config: PartnerAccessConfig, _actorId?: string): Promise<void> {
    void _actorId
    this.current = structuredClone(config)
  }
}

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/partner_access_config/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

export class MysqlPartnerAccessStore implements PartnerAccessStore {
  async ensureSchema(): Promise<void> {
    await getDb().execute(sql`
      CREATE TABLE IF NOT EXISTS partner_access_config (
        id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
        config_json JSON NOT NULL,
        updated_at DATETIME NOT NULL,
        updated_by VARCHAR(128) NOT NULL
      )
    `)
  }

  async load(): Promise<PartnerAccessConfig | null> {
    try {
      const rows = await getDb().select().from(partnerAccessConfigTable).limit(1)
      const row = rows[0]
      if (!row) return null
      return row.configJson as PartnerAccessConfig
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }

  async save(config: PartnerAccessConfig, actorId: string): Promise<void> {
    await this.ensureSchema()
    const now = new Date()
    await getDb()
      .insert(partnerAccessConfigTable)
      .values({ id: SINGLETON_ID, configJson: config, updatedAt: now, updatedBy: actorId })
      .onDuplicateKeyUpdate({ set: { configJson: config, updatedAt: now, updatedBy: actorId } })
  }
}

let testStore: PartnerAccessStore | null = null

export function getPartnerAccessStore(): PartnerAccessStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlPartnerAccessStore()
  return new InMemoryPartnerAccessStore()
}

export function __setPartnerAccessStoreForTests(store: PartnerAccessStore | null): void {
  testStore = store
}

/** true quando o backend durável é o Cloud SQL (afeta o rótulo de durabilidade). */
export function partnerAccessDurabilityIsCloudSql(): boolean {
  return !testStore && Boolean(process.env.DATABASE_URL)
}
