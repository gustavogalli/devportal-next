import { datetime, json, mysqlTable, tinyint, varchar } from 'drizzle-orm/mysql-core'

// Persistência durável da matriz de acesso de parceiros (config singleton id=1).
// Substitui o \Drupal::state() do PartnerAccessPolicyTrait. Node-owned; criada
// por `ensureSchema()` (CREATE TABLE IF NOT EXISTS). Aplicação real gated.

export const partnerAccessConfigTable = mysqlTable('partner_access_config', {
  id: tinyint('id', { unsigned: true }).primaryKey(),
  configJson: json('config_json').notNull(),
  updatedAt: datetime('updated_at').notNull(),
  updatedBy: varchar('updated_by', { length: 128 }).notNull(),
})
