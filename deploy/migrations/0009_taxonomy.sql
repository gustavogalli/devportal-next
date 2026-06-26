-- Bloco 2 (taxonomia) — vocabulários + termos hierárquicos gerenciáveis.
--
-- Tabelas Node-owned que substituem a taxonomia do portal antigo. Os termos
-- organizam o catálogo/conteúdo; a página pública de um termo casa pelo `name`
-- com as `categories` dos itens do catálogo (sem migrar api_docs).
--
-- O código (MysqlTaxonomyStore.ensureSchema) cria as tabelas de forma idempotente;
-- esta migração formaliza o schema para aplicação manual no Cloud SQL HML.
-- Espelha src/db/taxonomy_schema.ts e o CREATE inline do store. Idempotente.
-- HML-only; aplicar com confirmação do owner. Sem mutação externa por código.
--   mysql -u portaldb_user -p'<pw>' -h 127.0.0.1 devportal < 0009_taxonomy.sql

CREATE TABLE IF NOT EXISTS taxonomy_vocabularies (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  machine_name VARCHAR(128) NOT NULL,
  label VARCHAR(255) NOT NULL,
  description VARCHAR(512) NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uq_vocab_machine (machine_name)
);

CREATE TABLE IF NOT EXISTS taxonomy_terms (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  vocabulary_id VARCHAR(64) NOT NULL,
  parent_id VARCHAR(64) NULL,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(191) NOT NULL,
  description VARCHAR(512) NOT NULL,
  weight INT NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uq_term_slug (slug),
  INDEX idx_term_vocab (vocabulary_id),
  INDEX idx_term_parent (parent_id)
);
