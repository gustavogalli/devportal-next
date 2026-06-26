-- API Docs/Admin Catalog CRUD tables (NOVA, Node-owned, NÃO Drupal-managed).
--
-- HML-only replacement for Drupal apidoc writes. The existing generated
-- content/apis seed remains a read fallback; these tables store admin-created
-- docs and overrides for migrated Drupal NIDs.
--
-- Aplicar somente com confirmação explícita do owner. Exemplo HML:
--   gcloud compute ssh --tunnel-through-iap --project prj-apigee-diag-hml \
--     --zone us-central1-a linux-apigee-portal-drupal-hml-001 \
--     --command "mysql -u portaldb_user -p'<password>' -h 127.0.0.1 devportal < /tmp/0002_api_docs.sql"
--
-- Idempotente — usa IF NOT EXISTS. Não usar DEV/PRD.

CREATE TABLE IF NOT EXISTS api_docs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  legacy_nid INT UNSIGNED NULL,
  slug VARCHAR(200) NOT NULL,
  title VARCHAR(160) NOT NULL,
  summary VARCHAR(500) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  api_products_json TEXT NOT NULL,
  openapi_spec MEDIUMTEXT NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  updated_by VARCHAR(128) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_api_docs_slug (slug),
  UNIQUE KEY uniq_api_docs_legacy_nid (legacy_nid),
  KEY idx_api_docs_published (is_published),
  KEY idx_api_docs_updated_at (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci AUTO_INCREMENT=1000;

CREATE TABLE IF NOT EXISTS api_doc_versions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  api_doc_id BIGINT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL,
  snapshot_json MEDIUMTEXT NOT NULL,
  created_at DATETIME NOT NULL,
  created_by VARCHAR(128) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_api_doc_versions_doc_version (api_doc_id, version),
  KEY idx_api_doc_versions_doc (api_doc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Rollback manual, se necessário:
-- DROP TABLE IF EXISTS api_doc_versions;
-- DROP TABLE IF EXISTS api_docs;

