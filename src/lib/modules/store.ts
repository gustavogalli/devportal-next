import 'server-only'
import { cache } from 'react'
import { sql } from 'drizzle-orm'
import { getDb } from '@/db'
import { portalModuleState } from '@/db/modules_schema'
import { MODULE_CATALOG, getModuleDef, isValidModuleName, type ModuleDef } from './catalog'

// Bloco 3 (extensões/módulos) — estado habilitado/desabilitado das capacidades do
// portal ("Extend"). Os metadados vêm do catálogo estático; aqui persiste-se só o
// override de quem foi ligado/desligado. Módulos `core` são sempre habilitados.
// Padrão dos demais stores: InMemory + Mysql + ensureSchema idempotente (gated).

export type ModuleState = ModuleDef & { enabled: boolean }

export class ModuleStoreError extends Error {
  readonly statusCode: number
  constructor(message: string, statusCode: number) {
    super(message)
    this.name = 'ModuleStoreError'
    this.statusCode = statusCode
  }
}

/** Estado efetivo: core sempre on; senão override persistido; senão default. */
function effectiveState(def: ModuleDef, override: boolean | undefined): ModuleState {
  const enabled = def.core ? true : override ?? def.defaultEnabled
  return { ...def, enabled }
}

export interface ModuleStore {
  ensureSchema(): Promise<void>
  list(): Promise<ModuleState[]>
  setEnabled(machineName: string, enabled: boolean): Promise<ModuleState>
}

// ---------- InMemory ----------

export class InMemoryModuleStore implements ModuleStore {
  private overrides = new Map<string, boolean>()

  constructor(seed: Record<string, boolean> = {}) {
    for (const [k, v] of Object.entries(seed)) this.overrides.set(k, v)
  }

  async ensureSchema(): Promise<void> {
    // no-op (in-memory)
  }

  async list(): Promise<ModuleState[]> {
    return MODULE_CATALOG.map((def) => effectiveState(def, this.overrides.get(def.machineName)))
  }

  async setEnabled(machineName: string, enabled: boolean): Promise<ModuleState> {
    const def = getModuleDef(machineName)
    if (!def) throw new ModuleStoreError('Módulo desconhecido.', 404)
    if (def.core && !enabled) {
      throw new ModuleStoreError('Módulo essencial não pode ser desativado.', 422)
    }
    this.overrides.set(machineName, enabled)
    return effectiveState(def, enabled)
  }
}

// ---------- Mysql ----------

function isMissingTable(err: unknown): boolean {
  const code = (err as { code?: unknown })?.code
  const message = err instanceof Error ? err.message : String(err)
  return (
    code === 'ER_NO_SUCH_TABLE'
    || (/portal_module_state/i.test(message) && /doesn't exist|not exist|unknown table/i.test(message))
  )
}

export class MysqlModuleStore implements ModuleStore {
  async ensureSchema(): Promise<void> {
    await getDb().execute(sqlCreateTable)
  }

  async list(): Promise<ModuleState[]> {
    let overrides = new Map<string, boolean>()
    try {
      const rows = await getDb().select().from(portalModuleState)
      overrides = new Map(rows.map((r) => [r.machineName, r.enabled === 1]))
    } catch (err) {
      if (!isMissingTable(err)) throw err
      // tabela ausente → todos no default
    }
    return MODULE_CATALOG.map((def) => effectiveState(def, overrides.get(def.machineName)))
  }

  async setEnabled(machineName: string, enabled: boolean): Promise<ModuleState> {
    const def = getModuleDef(machineName)
    if (!def) throw new ModuleStoreError('Módulo desconhecido.', 404)
    if (def.core && !enabled) {
      throw new ModuleStoreError('Módulo essencial não pode ser desativado.', 422)
    }
    await this.ensureSchema()
    const value = enabled ? 1 : 0
    await getDb()
      .insert(portalModuleState)
      .values({ machineName, enabled: value, updatedAt: new Date() })
      .onDuplicateKeyUpdate({ set: { enabled: value, updatedAt: new Date() } })
    return effectiveState(def, enabled)
  }
}

const sqlCreateTable = sql`
  CREATE TABLE IF NOT EXISTS portal_module_state (
    machine_name VARCHAR(128) NOT NULL PRIMARY KEY,
    enabled INT NOT NULL,
    updated_at DATETIME NOT NULL
  )
`

let memoryStore: InMemoryModuleStore | undefined
let testStore: ModuleStore | null = null

function getActiveStore(): ModuleStore {
  if (testStore) return testStore
  if (process.env.DATABASE_URL) return new MysqlModuleStore()
  memoryStore ??= new InMemoryModuleStore()
  return memoryStore
}

export function __setModuleStoreForTests(store: ModuleStore | null): void {
  testStore = store
  memoryStore = undefined
}

// --- API pública ---

export const listModules = cache((): Promise<ModuleState[]> => getActiveStore().list())
export function setModuleEnabled(machineName: string, enabled: boolean): Promise<ModuleState> {
  return getActiveStore().setEnabled(machineName, enabled)
}
export { isValidModuleName }
