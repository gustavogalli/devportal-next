-- A1 (write-side de usuários) — estado do portal por usuário.
--
-- O schema Drupal (users_field_data.status) só modela 0/1 (blocked/active) e não
-- tem "pending" nem "email_verified". Esta tabela Node-owned guarda o estado do
-- portal (pending/active/blocked + email_verified_at) para os usuários geridos
-- pelo BFF. Usuários legados sem linha aqui caem no fallback derivado do Drupal
-- (status=1 → active+verified; status=0 → blocked). users_field_data.status é
-- mantido sincronizado (active=1, pending/blocked=0) para compat de leitura.
--
-- Idempotente (IF NOT EXISTS). HML-only; aplicar com confirmação do owner.
--   mysql -u portaldb_user -p'<pw>' -h 127.0.0.1 devportal < 0005_devportal_user_state.sql

CREATE TABLE IF NOT EXISTS devportal_user_state (
  uid INT UNSIGNED NOT NULL PRIMARY KEY,
  portal_status VARCHAR(16) NOT NULL,
  email_verified_at INT UNSIGNED NULL,
  created INT UNSIGNED NOT NULL,
  updated INT UNSIGNED NOT NULL,
  INDEX idx_portal_status (portal_status)
);
