import { bigint, int, json, mysqlTable, serial, varchar, text } from 'drizzle-orm/mysql-core'

// Auditoria de plataforma — 4 tabelas Node-owned (substituem as dasa_platform_*
// do Drupal). Criadas idempotentemente por `ensurePlatformAuditSchema()`
// (CREATE TABLE IF NOT EXISTS). A aplicação real no Cloud SQL HML é gated.
//
// Timestamps em segundos Unix (int) — paridade com o modelo de auditoria do
// portal; evita ambiguidade de timezone do DATETIME.

export const platformAuditEvent = mysqlTable('dasa_platform_audit_event', {
  id: serial('id').primaryKey(),
  created: int('created', { unsigned: true }).notNull(),
  source: varchar('source', { length: 64 }).notNull(),
  eventType: varchar('event_type', { length: 64 }).notNull(),
  severity: varchar('severity', { length: 16 }).notNull(),
  subjectType: varchar('subject_type', { length: 64 }).notNull(),
  subjectId: varchar('subject_id', { length: 255 }).notNull(),
  checksum: varchar('checksum', { length: 64 }).notNull(),
  payload: json('payload'),
})

export const platformActiveAlert = mysqlTable('dasa_platform_active_alert', {
  id: serial('id').primaryKey(),
  alertKey: varchar('alert_key', { length: 190 }).notNull().unique(),
  firstSeen: int('first_seen', { unsigned: true }).notNull(),
  lastSeen: int('last_seen', { unsigned: true }).notNull(),
  resolvedAt: int('resolved_at', { unsigned: true }),
  source: varchar('source', { length: 64 }).notNull(),
  severity: varchar('severity', { length: 16 }).notNull(),
  type: varchar('type', { length: 64 }).notNull(),
  subjectType: varchar('subject_type', { length: 64 }).notNull(),
  subjectId: varchar('subject_id', { length: 255 }).notNull(),
  message: text('message').notNull(),
  payload: json('payload'),
})

export const platformVersionDiff = mysqlTable('dasa_platform_version_diff', {
  id: serial('id').primaryKey(),
  created: int('created', { unsigned: true }).notNull(),
  source: varchar('source', { length: 64 }).notNull(),
  apiSlug: varchar('api_slug', { length: 190 }).notNull(),
  apiTitle: varchar('api_title', { length: 255 }).notNull(),
  version: varchar('version', { length: 64 }).notNull(),
  previousChecksum: varchar('previous_checksum', { length: 64 }),
  currentChecksum: varchar('current_checksum', { length: 64 }).notNull(),
  addedCount: int('added_count', { unsigned: true }).notNull(),
  removedCount: int('removed_count', { unsigned: true }).notNull(),
  changedCount: int('changed_count', { unsigned: true }).notNull(),
  payload: json('payload'),
})

export const platformCredentialSnapshot = mysqlTable('dasa_platform_credential_snapshot', {
  id: serial('id').primaryKey(),
  consumerKeyHash: varchar('consumer_key_hash', { length: 64 }).notNull().unique(),
  payloadChecksum: varchar('payload_checksum', { length: 64 }).notNull(),
  snapshotPayload: json('snapshot_payload'),
  created: int('created', { unsigned: true }).notNull(),
  firstDetected: int('first_detected', { unsigned: true }).notNull(),
  lastDetected: int('last_detected', { unsigned: true }).notNull(),
  source: varchar('source', { length: 64 }).notNull(),
  appId: varchar('app_id', { length: 190 }).notNull(),
  appName: varchar('app_name', { length: 255 }).notNull(),
  developerId: varchar('developer_id', { length: 190 }).notNull(),
  status: varchar('status', { length: 64 }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }),
})
