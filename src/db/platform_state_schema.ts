import { int, json, mysqlTable, varchar } from 'drizzle-orm/mysql-core'

// Estado genérico de plataforma (key-value) — análogo Node-owned das STATE keys
// do portal (apigee_discovery_automation, apigee_discovery_registry,
// platform_audit_schema_ready, …). Uma linha por chave. Criada idempotentemente
// (CREATE TABLE IF NOT EXISTS), gated no Cloud SQL HML.

export const platformState = mysqlTable('dasa_platform_state', {
  stateKey: varchar('state_key', { length: 190 }).primaryKey(),
  value: json('value'),
  updatedAt: int('updated_at', { unsigned: true }).notNull(),
})
