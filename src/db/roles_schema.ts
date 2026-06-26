import { datetime, int, mysqlTable, text, varchar } from 'drizzle-orm/mysql-core'

// Bloco 3 (papéis & permissões) — definições de papéis do portal, Node-owned.
// Cada papel concede um conjunto de permissões (PERMISSIONS, JSON). A atribuição
// de papéis a usuários continua no store de usuários (parallel-run Drupal); aqui
// governa-se o que cada papel pode fazer. Tabela criada por ensureSchema
// (CREATE TABLE IF NOT EXISTS); aplicação no Cloud SQL HML é gated.

export const portalRoles = mysqlTable('portal_roles', {
  id: varchar('id', { length: 64 }).primaryKey(),
  machineName: varchar('machine_name', { length: 128 }).notNull(),
  label: varchar('label', { length: 255 }).notNull(),
  description: varchar('description', { length: 512 }).notNull(),
  // JSON array de chaves de permissão (subconjunto de PERMISSION_KEYS).
  permissionsJson: text('permissions_json').notNull(),
  // 1 = papel de sistema (não excluível): anonymous/authenticated/administrator.
  isSystem: int('is_system').notNull(),
  weight: int('weight').notNull(),
  createdAt: datetime('created_at').notNull(),
  updatedAt: datetime('updated_at').notNull(),
})
