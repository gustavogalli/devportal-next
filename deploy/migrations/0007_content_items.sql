-- CMS — conteúdo editorial gerenciável do portal (blog/docs/faq/páginas).
--
-- Tabela Node-owned que substitui os nós editoriais do portal antigo. Body em
-- Markdown (renderizado com sanitização própria em src/lib/markdown). O código
-- (MysqlContentStore.ensureSchema) já cria a tabela de forma idempotente; esta
-- migração formaliza o schema para aplicação manual no Cloud SQL HML.
--
-- Espelha exatamente o CREATE do store (src/lib/content/store.ts) e o schema
-- Drizzle (src/db/content_schema.ts). Idempotente (IF NOT EXISTS).
-- HML-only; aplicar com confirmação do owner. Sem mutação externa por código.
--   mysql -u portaldb_user -p'<pw>' -h 127.0.0.1 devportal < 0007_content_items.sql

CREATE TABLE IF NOT EXISTS content_items (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  type VARCHAR(16) NOT NULL,
  slug VARCHAR(191) NOT NULL,
  title VARCHAR(255) NOT NULL,
  summary VARCHAR(512) NOT NULL,
  body_markdown TEXT NOT NULL,
  status VARCHAR(16) NOT NULL,
  author_id VARCHAR(128) NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  published_at DATETIME NULL,
  INDEX idx_content_type_status (type, status),
  INDEX idx_content_type_slug (type, slug)
);
