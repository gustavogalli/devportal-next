import { int, json, mysqlTable, serial, text, varchar } from 'drizzle-orm/mysql-core'

// Fila durável de discovery sync (substitui o ApigeeDiscoverySyncWorker do
// Drupal). Node-owned; criada por `ensureSchema()` (CREATE TABLE IF NOT EXISTS).
// Timestamps em segundos Unix.

export const discoveryQueue = mysqlTable('dasa_portal_discovery_queue', {
  id: serial('id').primaryKey(),
  source: varchar('source', { length: 64 }).notNull(),
  // pending | processing | success | failed
  status: varchar('status', { length: 16 }).notNull(),
  payload: json('payload'),
  queuedAt: int('queued_at', { unsigned: true }).notNull(),
  startedAt: int('started_at', { unsigned: true }),
  finishedAt: int('finished_at', { unsigned: true }),
  attempts: int('attempts', { unsigned: true }).notNull(),
  error: text('error'),
})
