import { datetime, int, mediumtext, mysqlTable, serial, text, tinyint, varchar } from 'drizzle-orm/mysql-core'

// API Docs CRUD Node-owned tables.
//
// These tables live beside the reused Drupal auth tables in the same HML MySQL
// database. They are intentionally not Drupal-managed: this is the replacement
// for the remaining Drupal API Catalog write surface.

export const apiDocs = mysqlTable('api_docs', {
  id: serial('id').primaryKey(),
  legacyNid: int('legacy_nid', { unsigned: true }),
  slug: varchar('slug', { length: 200 }).notNull().unique(),
  title: varchar('title', { length: 160 }).notNull(),
  summary: varchar('summary', { length: 500 }).notNull(),
  body: mediumtext('body').notNull(),
  apiProductsJson: text('api_products_json').notNull(),
  // Categorias e imagem são opcionais — colunas anuláveis para não exigir
  // backfill ao aplicar a migração na tabela existente.
  categoriesJson: text('categories_json'),
  imageUrl: varchar('image_url', { length: 1024 }),
  openapiSpec: mediumtext('openapi_spec'),
  isPublished: tinyint('is_published').notNull(),
  version: int('version', { unsigned: true }).notNull(),
  createdAt: datetime('created_at').notNull(),
  updatedAt: datetime('updated_at').notNull(),
  updatedBy: varchar('updated_by', { length: 128 }).notNull(),
})

export const apiDocVersions = mysqlTable('api_doc_versions', {
  id: serial('id').primaryKey(),
  apiDocId: int('api_doc_id', { unsigned: true }).notNull(),
  version: int('version', { unsigned: true }).notNull(),
  snapshotJson: mediumtext('snapshot_json').notNull(),
  createdAt: datetime('created_at').notNull(),
  createdBy: varchar('created_by', { length: 128 }).notNull(),
})

