import { datetime, int, mysqlTable, text, varchar } from 'drizzle-orm/mysql-core'

// Conteúdo gerenciável do portal (blog/docs/faq/páginas) — Node-owned, substitui
// os nós de conteúdo editorial do portal antigo. Body em Markdown (renderizado
// com sanitização própria em src/lib/markdown). Tabela criada por
// ensureContentSchema (CREATE TABLE IF NOT EXISTS); a aplicação real no Cloud SQL
// HML é gated (sem mutação externa sem confirmação do owner).

export const contentItems = mysqlTable('content_items', {
  id: varchar('id', { length: 64 }).primaryKey(),
  type: varchar('type', { length: 16 }).notNull(),
  slug: varchar('slug', { length: 191 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  summary: varchar('summary', { length: 512 }).notNull(),
  bodyMarkdown: text('body_markdown').notNull(),
  status: varchar('status', { length: 16 }).notNull(),
  authorId: varchar('author_id', { length: 128 }).notNull(),
  createdAt: datetime('created_at').notNull(),
  updatedAt: datetime('updated_at').notNull(),
  publishedAt: datetime('published_at'),
  // Bloco 1 (workflow/moderação) — quando status = 'scheduled', a data/hora em
  // que o item deve passar a público. NULL para os demais estados.
  scheduledFor: datetime('scheduled_for'),
})

// Bloco 1 (workflow/moderação) — histórico de revisões de conteúdo. Cada
// create/update/revert grava um snapshot completo do estado resultante (estilo
// "revisions" do portal antigo), permitindo auditar e reverter. Node-owned;
// tabela gated (CREATE TABLE IF NOT EXISTS em ensureSchema).
export const contentRevisions = mysqlTable('content_revisions', {
  id: varchar('id', { length: 64 }).primaryKey(),
  contentId: varchar('content_id', { length: 64 }).notNull(),
  revision: int('revision').notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  summary: varchar('summary', { length: 512 }).notNull(),
  bodyMarkdown: text('body_markdown').notNull(),
  slug: varchar('slug', { length: 191 }).notNull(),
  status: varchar('status', { length: 16 }).notNull(),
  scheduledFor: datetime('scheduled_for'),
  editorId: varchar('editor_id', { length: 128 }).notNull(),
  note: varchar('note', { length: 512 }).notNull(),
  createdAt: datetime('created_at').notNull(),
})
