import { mysqlTable, varchar, int, tinyint, serial } from 'drizzle-orm/mysql-core'

// Phase 5 Wave 11 (V3 — 2026-06-16) — schema Drizzle MYSQL mirror das tabelas
// Drupal existentes em Cloud SQL HML (`apigee-portal-drupal-hml`).
//
// Q-FE-AUTH-01 V3 decision: REUSAR Drupal users_field_data (MESMA tabela).
// BFF Node lê/escreve via MySQL2 + Drizzle. Phase 6 cutover = Drupal stops,
// BFF vira owner total. Zero migração de dados.
//
// IMPORTANTE: este schema MIRROR Drupal — NÃO usar drizzle-kit migrate.
// Tabelas já existem (geridas pelo Drupal core install). Adicionar/alterar
// colunas precisa ser feito via Drupal update hook (entity_update.php).
//
// Refs Drupal 10 schema:
// - users (entity canônica) — uid, uuid, langcode
// - users_field_data — atributos por language (revisões)
//   campos: uid, langcode, preferred_langcode, preferred_admin_langcode,
//   name, pass (hash), mail, timezone, status, created, changed, access,
//   login, init, default_langcode
// - user__roles (Drupal field table) — entity_id, langcode, roles_target_id

// ⚠️ READ-ONLY na perspectiva schema (não criar migration). Drizzle precisa
// das definições só para query type-safe.

export const usersTable = mysqlTable('users', {
  uid: serial('uid').primaryKey(), // bigint unsigned auto_increment
  uuid: varchar('uuid', { length: 128 }).notNull().unique(),
  langcode: varchar('langcode', { length: 12 }).notNull(),
})

export const usersFieldData = mysqlTable('users_field_data', {
  // Confirmado 2026-06-16 via DESC: uid INT UNSIGNED (não bigint como assumido).
  uid: int('uid', { unsigned: true }).notNull(),
  langcode: varchar('langcode', { length: 12 }).notNull(),
  preferredLangcode: varchar('preferred_langcode', { length: 12 }),
  preferredAdminLangcode: varchar('preferred_admin_langcode', { length: 12 }),
  name: varchar('name', { length: 60 }).notNull(),
  // Hash format Drupal varia entre installs:
  // - $S$... (phpass SHA-512, Drupal 7-9 default) — Wave 13 LegacyHashError
  // - $2y$... (bcrypt, Drupal 10+ password_hash function)
  // - $argon2id$... (Drupal 10.3+ se password_hash_algorithm=PASSWORD_ARGON2ID)
  pass: varchar('pass', { length: 255 }),
  mail: varchar('mail', { length: 254 }),
  timezone: varchar('timezone', { length: 32 }),
  status: tinyint('status'),
  // Unix timestamps (Drupal armazena como int).
  created: int('created').notNull(),
  changed: int('changed'),
  access: int('access').notNull(),
  login: int('login'),
  init: varchar('init', { length: 254 }),
  defaultLangcode: tinyint('default_langcode').notNull(),
  // ✅ Confirmado em DASA Drupal install (custom fields existem):
  firstName: varchar('first_name', { length: 64 }),
  lastName: varchar('last_name', { length: 64 }),
})

// Estado do portal por usuário (Node-owned, NÃO Drupal). Guarda o que o schema
// Drupal não modela: pending/active/blocked + email_verified_at. Ligado por uid.
// Usuários sem linha aqui usam o fallback derivado do Drupal status (legados).
// Migração: deploy/migrations/0005_devportal_user_state.sql.
export const devportalUserState = mysqlTable('devportal_user_state', {
  uid: int('uid', { unsigned: true }).notNull().primaryKey(),
  portalStatus: varchar('portal_status', { length: 16 }).notNull(),
  emailVerifiedAt: int('email_verified_at', { unsigned: true }),
  created: int('created', { unsigned: true }).notNull(),
  updated: int('updated', { unsigned: true }).notNull(),
})

// Drupal roles via field table user__roles:
//   entity_id (uid) | langcode | deleted | delta | roles_target_id
// Per Drupal entity field API. Para lookup simples: SELECT roles_target_id WHERE entity_id=?
export const userRoles = mysqlTable('user__roles', {
  bundle: varchar('bundle', { length: 128 }).notNull(),
  deleted: tinyint('deleted').notNull(),
  entityId: int('entity_id', { unsigned: true }).notNull(),
  revisionId: int('revision_id', { unsigned: true }).notNull(),
  langcode: varchar('langcode', { length: 12 }).notNull(),
  delta: int('delta', { unsigned: true }).notNull(),
  rolesTargetId: varchar('roles_target_id', { length: 32 }).notNull(),
})

// Tipo unified que userService manipula — derivado do JOIN dos 3 tables.
// Drizzle não infere automaticamente; definimos manualmente.
export type DrupalUser = {
  uid: number
  uuid: string
  name: string // username Drupal (não usado como identidade no BFF)
  mail: string
  passwordHash: string // raw hash do Drupal (pass field)
  status: 0 | 1
  roles: string[] // resolvido via JOIN com user__roles
  emailVerified: boolean // Drupal: status=1 implies email verified (sem coluna específica)
  createdAt: Date // do `created` int Unix → Date
  updatedAt: Date // do `changed` int Unix → Date
  lastLoginAt: Date | null
}

// Para tests + Phase 5 spike, mantemos type compatível com legado in-memory.
// Wave 11.1 (próxima sessão) implementará usersStore.ts que faz query MySQL real.
