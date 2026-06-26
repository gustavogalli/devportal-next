import { json, mysqlTable, serial, varchar } from 'drizzle-orm/mysql-core'

// Histórico de runs de discovery dry-run (STATE apigee_discovery_history do
// portal). Antes era um array in-memory (perdido a cada restart); agora é
// durável (cap MAX_HISTORY na leitura/poda). Criada idempotentemente, gated.

export const platformSyncDiscoveryHistory = mysqlTable('dasa_platform_sync_discovery_history', {
  seq: serial('seq').primaryKey(),
  entryId: varchar('entry_id', { length: 64 }).notNull(),
  createdAt: varchar('created_at', { length: 32 }).notNull(),
  actorId: varchar('actor_id', { length: 190 }).notNull(),
  requestId: varchar('request_id', { length: 190 }).notNull(),
  highestSeverity: varchar('highest_severity', { length: 16 }).notNull(),
  summary: json('summary').notNull(),
})
