-- Phase 5 Wave 11.1.1 — auth_tokens table (NOVA, NÃO Drupal-managed).
--
-- Owner cravou 2026-06-16: fluxo de aprovação Drupal + emails. Tokens TTL
-- para email verify (1h) + password reset (1h). Tabela vive ao lado das
-- Drupal tables no mesmo MySQL HML.
--
-- Aplicar via:
--   gcloud compute ssh --tunnel-through-iap --project prj-apigee-diag-hml \
--     --zone us-central1-a linux-apigee-portal-drupal-hml-001 \
--     --command "mysql -u portaldb_user -p<REDACTED> -h 127.0.0.1 devportal < /tmp/0001_auth_tokens.sql"
--
-- Idempotente — usa IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS auth_tokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  purpose ENUM('email_verify', 'password_reset') NOT NULL,
  token_hash VARCHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_token_hash (token_hash),
  KEY idx_purpose_hash (purpose, token_hash),
  KEY idx_expires (expires_at),
  KEY idx_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Rollback (manual):
-- DROP TABLE IF EXISTS auth_tokens;
