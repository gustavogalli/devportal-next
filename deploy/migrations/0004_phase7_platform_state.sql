-- Fase 7 — plataforma não-HTTP: tabelas Node-owned para os version diffs por
-- operação, o estado genérico (STATE keys) e o histórico de discovery dry-run.
-- NÃO Drupal-managed. Complementa a 0003 (auditoria/fila já criadas lá).
--
-- Aplicar SOMENTE com confirmação explícita do owner. Exemplo HML:
--   gcloud compute ssh --tunnel-through-iap --project prj-apigee-diag-hml \
--     --zone us-central1-a linux-apigee-portal-drupal-hml-001 \
--     --command "mysql -u portaldb_user -p'<password>' -h 127.0.0.1 devportal < /tmp/0004_phase7_platform_state.sql"
--
-- Idempotente — usa IF NOT EXISTS. HML-only; não usar DEV/PRD.
-- O código também cria estas tabelas em runtime via os `ensureSchema()`; este
-- arquivo é o artefato de migração revisável para aplicação manual controlada.

-- Snapshot de operações por API (state key platform_operation_snapshot): guarda
-- o conjunto de fingerprints da última reconciliação por slug, base do version diff.
CREATE TABLE IF NOT EXISTS dasa_platform_operation_snapshot (
  slug VARCHAR(190) NOT NULL PRIMARY KEY,
  version VARCHAR(64) NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  operations JSON NOT NULL,
  updated_at INT UNSIGNED NOT NULL
);

-- Estado genérico key-value — análogo Node-owned das STATE keys do portal
-- (apigee_discovery_automation, apigee_discovery_registry, platform_audit_schema_ready).
CREATE TABLE IF NOT EXISTS dasa_platform_state (
  state_key VARCHAR(190) NOT NULL PRIMARY KEY,
  value JSON NULL,
  updated_at INT UNSIGNED NOT NULL
);

-- Histórico de runs de discovery dry-run (STATE apigee_discovery_history);
-- antes era array in-memory. Retenção (cap MAX_HISTORY=20) feita pelo código.
CREATE TABLE IF NOT EXISTS dasa_platform_sync_discovery_history (
  seq BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  entry_id VARCHAR(64) NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  actor_id VARCHAR(190) NOT NULL,
  request_id VARCHAR(190) NOT NULL,
  highest_severity VARCHAR(16) NOT NULL,
  summary JSON NOT NULL
);
