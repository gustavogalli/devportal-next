import { datetime, int, mysqlTable, varchar } from 'drizzle-orm/mysql-core'

// Bloco 2 (taxonomia) — vocabulários + termos hierárquicos gerenciáveis,
// Node-owned. Substitui a taxonomia do portal antigo. Os termos organizam o
// catálogo/conteúdo: a página pública de um termo casa pelo `name` com as
// `categories` dos itens do catálogo (sem migrar api_docs). Tabelas criadas por
// ensureSchema (CREATE TABLE IF NOT EXISTS); aplicação no Cloud SQL HML é gated.

export const taxonomyVocabularies = mysqlTable('taxonomy_vocabularies', {
  id: varchar('id', { length: 64 }).primaryKey(),
  machineName: varchar('machine_name', { length: 128 }).notNull(),
  label: varchar('label', { length: 255 }).notNull(),
  description: varchar('description', { length: 512 }).notNull(),
  createdAt: datetime('created_at').notNull(),
  updatedAt: datetime('updated_at').notNull(),
})

export const taxonomyTerms = mysqlTable('taxonomy_terms', {
  id: varchar('id', { length: 64 }).primaryKey(),
  vocabularyId: varchar('vocabulary_id', { length: 64 }).notNull(),
  // Termo-pai (mesma vocabulary) para hierarquia; NULL = termo de raiz.
  parentId: varchar('parent_id', { length: 64 }),
  name: varchar('name', { length: 255 }).notNull(),
  // slug único globalmente → rota pública /categories/[slug].
  slug: varchar('slug', { length: 191 }).notNull(),
  description: varchar('description', { length: 512 }).notNull(),
  weight: int('weight').notNull(),
  createdAt: datetime('created_at').notNull(),
  updatedAt: datetime('updated_at').notNull(),
})
