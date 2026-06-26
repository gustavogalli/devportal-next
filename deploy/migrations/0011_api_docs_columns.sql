-- Colunas categories_json / image_url na api_docs (catálogo rico — fechado no
-- noite/7, mas sem migração própria). A 0002 criou a tabela SEM essas colunas e
-- o ensureSchema (CREATE TABLE IF NOT EXISTS) não altera tabela existente.
--
-- MySQL 8 não tem ADD COLUMN IF NOT EXISTS → guardado por information_schema:
-- só altera se a tabela existir E a coluna faltar (idempotente; re-rodar é no-op).
-- HML-only; aplicar com confirmação do owner. Sem mutação externa por código.

SET @has_tbl := (SELECT COUNT(*) FROM information_schema.tables
  WHERE table_schema = DATABASE() AND table_name = 'api_docs');

SET @has_cat := (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'api_docs' AND column_name = 'categories_json');
SET @ddl_cat := IF(@has_tbl = 1 AND @has_cat = 0,
  'ALTER TABLE api_docs ADD COLUMN categories_json TEXT NULL', 'DO 0');
PREPARE s1 FROM @ddl_cat; EXECUTE s1; DEALLOCATE PREPARE s1;

SET @has_img := (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'api_docs' AND column_name = 'image_url');
SET @ddl_img := IF(@has_tbl = 1 AND @has_img = 0,
  'ALTER TABLE api_docs ADD COLUMN image_url VARCHAR(1024) NULL', 'DO 0');
PREPARE s2 FROM @ddl_img; EXECUTE s2; DEALLOCATE PREPARE s2;
