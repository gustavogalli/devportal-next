import { int, json, mysqlTable, varchar } from 'drizzle-orm/mysql-core'

// Snapshot de operações por API (state key `platform_operation_snapshot` do
// engine de plataforma). Guarda o conjunto de fingerprints de operações da
// última reconciliação por slug, para calcular os version diffs (added/removed/
// changed) na reconciliação seguinte. Node-owned; criada idempotentemente
// (CREATE TABLE IF NOT EXISTS), gated no Cloud SQL HML.

export const platformOperationSnapshot = mysqlTable('dasa_platform_operation_snapshot', {
  slug: varchar('slug', { length: 190 }).primaryKey(),
  version: varchar('version', { length: 64 }).notNull(),
  checksum: varchar('checksum', { length: 64 }).notNull(),
  operations: json('operations').notNull(),
  updatedAt: int('updated_at', { unsigned: true }).notNull(),
})
