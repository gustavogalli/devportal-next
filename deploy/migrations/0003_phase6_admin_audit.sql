-- Fase 6 — tabelas Node-owned: account-settings de aprovação, auditoria de
-- plataforma (4 tabelas) e fila de discovery. NÃO Drupal-managed.
--
-- Aplicar SOMENTE com confirmação explícita do owner. Exemplo HML:
--   gcloud compute ssh --tunnel-through-iap --project prj-apigee-diag-hml \
--     --zone us-central1-a linux-apigee-portal-drupal-hml-001 \
--     --command "mysql -u portaldb_user -p'<password>' -h 127.0.0.1 devportal < /tmp/0003_phase6_admin_audit.sql"
--
-- Idempotente — usa IF NOT EXISTS. HML-only; não usar DEV/PRD.
-- O código também cria estas tabelas em runtime via os `ensureSchema()`; este
-- arquivo é o artefato de migração revisável para aplicação manual controlada.

-- Account-settings de aprovação (singleton id=1). SMTP NÃO mora aqui (env).
CREATE TABLE IF NOT EXISTS admin_settings (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  registration_mode VARCHAR(32) NOT NULL,
  verify_mail TINYINT NOT NULL,
  notify_register_admin_created TINYINT NOT NULL,
  updated_at DATETIME NOT NULL,
  updated_by VARCHAR(128) NOT NULL
);

-- Auditoria de plataforma — evento.
CREATE TABLE IF NOT EXISTS dasa_platform_audit_event (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  created INT UNSIGNED NOT NULL,
  source VARCHAR(64) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  subject_type VARCHAR(64) NOT NULL,
  subject_id VARCHAR(255) NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  payload JSON NULL
);

-- Auditoria de plataforma — alerta ativo (upsert por alert_key).
CREATE TABLE IF NOT EXISTS dasa_platform_active_alert (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  alert_key VARCHAR(190) NOT NULL UNIQUE,
  first_seen INT UNSIGNED NOT NULL,
  last_seen INT UNSIGNED NOT NULL,
  resolved_at INT UNSIGNED NULL,
  source VARCHAR(64) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  type VARCHAR(64) NOT NULL,
  subject_type VARCHAR(64) NOT NULL,
  subject_id VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  payload JSON NULL
);

-- Auditoria de plataforma — diff de versão/operações.
CREATE TABLE IF NOT EXISTS dasa_platform_version_diff (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  created INT UNSIGNED NOT NULL,
  source VARCHAR(64) NOT NULL,
  api_slug VARCHAR(190) NOT NULL,
  api_title VARCHAR(255) NOT NULL,
  version VARCHAR(64) NOT NULL,
  previous_checksum VARCHAR(64) NULL,
  current_checksum VARCHAR(64) NOT NULL,
  added_count INT UNSIGNED NOT NULL,
  removed_count INT UNSIGNED NOT NULL,
  changed_count INT UNSIGNED NOT NULL,
  payload JSON NULL
);

-- Auditoria de plataforma — snapshot de credencial (upsert por consumer_key_hash).
CREATE TABLE IF NOT EXISTS dasa_platform_credential_snapshot (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  consumer_key_hash VARCHAR(64) NOT NULL UNIQUE,
  payload_checksum VARCHAR(64) NOT NULL,
  snapshot_payload JSON NULL,
  created INT UNSIGNED NOT NULL,
  first_detected INT UNSIGNED NOT NULL,
  last_detected INT UNSIGNED NOT NULL,
  source VARCHAR(64) NOT NULL,
  app_id VARCHAR(190) NOT NULL,
  app_name VARCHAR(255) NOT NULL,
  developer_id VARCHAR(190) NOT NULL,
  status VARCHAR(64) NOT NULL,
  expires_at BIGINT NULL
);

-- Fila durável de discovery sync (worker via systemd timer).
CREATE TABLE IF NOT EXISTS dasa_portal_discovery_queue (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source VARCHAR(64) NOT NULL,
  status VARCHAR(16) NOT NULL,
  payload JSON NULL,
  queued_at INT UNSIGNED NOT NULL,
  started_at INT UNSIGNED NULL,
  finished_at INT UNSIGNED NULL,
  attempts INT UNSIGNED NOT NULL,
  error TEXT NULL,
  INDEX idx_status (status)
);

-- Partner-access durável (config singleton em JSON).
CREATE TABLE IF NOT EXISTS partner_access_config (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  config_json JSON NOT NULL,
  updated_at DATETIME NOT NULL,
  updated_by VARCHAR(128) NOT NULL
);
