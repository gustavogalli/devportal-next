-- Bloco 3 (papéis & permissões + extensões/módulos).
--
-- (1) portal_roles: definições de papéis Node-owned (cada um concede um conjunto
--     de permissões — JSON). A atribuição de papéis a usuários continua no store
--     de usuários (parallel-run Drupal). Papéis de sistema (anonymous/authenticated/
--     administrator) são semeados pelo código (ensureSystemRoles), idempotente.
-- (2) portal_module_state: override de habilitado/desabilitado das capacidades do
--     portal (visão "Extend"); só persiste o que difere do default do catálogo.
--
-- O código (Mysql*Store.ensureSchema) cria as tabelas de forma idempotente; esta
-- migração formaliza o schema para aplicação manual no Cloud SQL HML. Idempotente.
-- HML-only; aplicar com confirmação do owner. Sem mutação externa por código.
--   mysql -u portaldb_user -p'<pw>' -h 127.0.0.1 devportal < 0010_roles_modules.sql

CREATE TABLE IF NOT EXISTS portal_roles (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  machine_name VARCHAR(128) NOT NULL,
  label VARCHAR(255) NOT NULL,
  description VARCHAR(512) NOT NULL,
  permissions_json TEXT NOT NULL,
  is_system INT NOT NULL,
  weight INT NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uq_role_machine (machine_name)
);

CREATE TABLE IF NOT EXISTS portal_module_state (
  machine_name VARCHAR(128) NOT NULL PRIMARY KEY,
  enabled INT NOT NULL,
  updated_at DATETIME NOT NULL
);
