-- Bloco 1 (workflow/moderação) — agendamento + histórico de revisões de conteúdo.
--
-- (1) Adiciona `scheduled_for` a content_items (quando status='scheduled', a
--     data/hora em que o item passa a público).
-- (2) Cria content_revisions: um snapshot completo por edição (create/update/
--     revert), permitindo auditar e reverter.
--
-- O código (MysqlContentStore.ensureSchema) cria content_revisions de forma
-- idempotente e o CREATE de content_items já inclui scheduled_for. Esta migração
-- formaliza o schema para aplicação manual no Cloud SQL HML; aplicar com
-- confirmação do owner (sem mutação externa por código). HML-only.
--   mysql -u portaldb_user -p'<pw>' -h 127.0.0.1 devportal < 0008_content_workflow.sql
--
-- NOTA: ADD COLUMN não é idempotente em MySQL < 8.0.29. Em bases que já tenham
-- content_items sem a coluna, rodar o ALTER uma única vez (ignore o erro
-- "Duplicate column name" em reexecução).

ALTER TABLE content_items
  ADD COLUMN scheduled_for DATETIME NULL AFTER published_at;

CREATE TABLE IF NOT EXISTS content_revisions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  content_id VARCHAR(64) NOT NULL,
  revision INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  summary VARCHAR(512) NOT NULL,
  body_markdown TEXT NOT NULL,
  slug VARCHAR(191) NOT NULL,
  status VARCHAR(16) NOT NULL,
  scheduled_for DATETIME NULL,
  editor_id VARCHAR(128) NOT NULL,
  note VARCHAR(512) NOT NULL,
  created_at DATETIME NOT NULL,
  -- UNIQUE garante numeração de revisão sem duplicatas (o store recomputa+retenta
  -- em caso de colisão por gravações concorrentes — ER_DUP_ENTRY).
  UNIQUE KEY uq_revision_content (content_id, revision)
);
