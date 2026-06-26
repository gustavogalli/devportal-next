import { datetime, mysqlTable, tinyint, varchar } from 'drizzle-orm/mysql-core'

// Account-settings de aprovação da tela de admin (substitui o user.settings do
// Drupal). Linha singleton (id=1). SMTP NÃO mora aqui — fica em env.
//
// Tabela Node-owned, criada por `ensureAdminSettingsSchema()` (CREATE TABLE IF
// NOT EXISTS). A aplicação real no Cloud SQL HML é gated (sem mutação externa
// sem confirmação do owner).

export const adminSettings = mysqlTable('admin_settings', {
  id: tinyint('id', { unsigned: true }).primaryKey(),
  registrationMode: varchar('registration_mode', { length: 32 }).notNull(),
  verifyMail: tinyint('verify_mail').notNull(),
  notifyRegisterAdminCreated: tinyint('notify_register_admin_created').notNull(),
  updatedAt: datetime('updated_at').notNull(),
  updatedBy: varchar('updated_by', { length: 128 }).notNull(),
})
