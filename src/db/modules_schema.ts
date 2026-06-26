import { datetime, int, mysqlTable, varchar } from 'drizzle-orm/mysql-core'

// Bloco 3 (extensões/módulos) — override de estado das capacidades do portal.
// Persiste só quem foi ligado/desligado vs o default do catálogo (catalog.ts).
// Tabela criada por ensureSchema (CREATE TABLE IF NOT EXISTS); aplicação gated.

export const portalModuleState = mysqlTable('portal_module_state', {
  machineName: varchar('machine_name', { length: 128 }).primaryKey(),
  enabled: int('enabled').notNull(),
  updatedAt: datetime('updated_at').notNull(),
})
