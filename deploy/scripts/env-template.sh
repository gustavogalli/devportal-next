#!/usr/bin/env bash
# Phase 6 — Gera /etc/devportal-next/env na VM HML com secrets reais.
#
# REQUISITOS prévios:
#   1. setup-vm.sh já rodou (appuser + dirs + Node + Cloud SQL Proxy + systemd + Nginx)
#   2. Você tem AUTH_SECRET, DB_PASSWORD, e demais segredos prontos
#
# IMPORTANTE: NÃO commitar /etc/devportal-next/env. Secrets só na VM.
# Produção: ideal é injetar via gcloud secrets versions access durante boot.
#
# Phase 6.0: aceitamos arquivo plain em /etc/devportal-next/env com chmod 600.

set -euo pipefail

PROJECT="${GCP_PROJECT:-prj-apigee-diag-hml}"
ZONE="${GCP_ZONE:-us-central1-a}"
VM="${VM_NAME:-linux-apigee-portal-drupal-hml-001}"
APIGEE_ORG="${APIGEE_ORG:-prj-apigee-diag-hml}"
APIGEE_ENV="${APIGEE_ENV:-hml}"

if [[ "$PROJECT" != "prj-apigee-diag-hml" ]]; then
  echo "ERRO: somente o projeto HML prj-apigee-diag-hml é permitido." >&2
  exit 1
fi

if [[ "$APIGEE_ORG" != "prj-apigee-diag-hml" ]]; then
  echo "ERRO: APIGEE_ORG deve ser confirmado como prj-apigee-diag-hml para HML." >&2
  exit 1
fi

if [[ "$APIGEE_ENV" != "hml" ]]; then
  echo "ERRO: somente APIGEE_ENV=hml é permitido neste projeto." >&2
  exit 1
fi

# Gera AUTH_SECRET aleatório se não informado
AUTH_SECRET="${AUTH_SECRET:-$(openssl rand -base64 48 | tr -d '/' | head -c 64)}"

# Cloud SQL Proxy + Workload Identity (preferred) ou SA key
# DB password — Workload Identity = sem password (auth_iam=true)
DB_USER="${DB_USER:-appuser}"
DB_PASS="${DB_PASS:-}" # vazio com Workload Identity
DB_NAME="${DB_NAME:-devportal}"

DATABASE_URL="${DATABASE_URL:-mysql://${DB_USER}${DB_PASS:+:$DB_PASS}@127.0.0.1:3306/${DB_NAME}}"

echo "=== Generate /etc/devportal-next/env on VM HML ==="
echo "  Project:      $PROJECT"
echo "  VM:           $VM"
echo "  Apigee org:   $APIGEE_ORG"
echo "  Apigee env:   $APIGEE_ENV"
echo "  AUTH_SECRET:  ${AUTH_SECRET:0:8}**** (rotation suportada — comma-separated)"
echo "  DATABASE_URL: mysql://${DB_USER}@127.0.0.1:3306/${DB_NAME}"
echo

read -p "Confirmar geração env (sobrescreve /etc/devportal-next/env)? [y/N]: " confirm
if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
  echo "Abortado."
  exit 0
fi

# Gera env file via SSH + sudo
gcloud compute ssh \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$VM" \
  --command "sudo bash -lc '
    set -euo pipefail
    cat >/etc/devportal-next/env <<ENVEOF
NODE_ENV=production
PORT=3000
HOSTNAME=127.0.0.1

# NextAuth v5 — Q-FE-AUTH-01 V3 (2026-06-16)
AUTH_SECRET=$AUTH_SECRET
AUTH_TRUST_HOST=true
NEXTAUTH_URL=https://portal-desenvolvedor-01-hml.dasa.com.br

# Cloud SQL HML reuse — database 'devportal' confirmado via gcloud
DATABASE_URL=$DATABASE_URL

# Apigee Management API — HML only
APIGEE_ORG=$APIGEE_ORG
APIGEE_ENV=$APIGEE_ENV
APIGEE_API_BASE=https://apigee.googleapis.com/v1

# argon2id tuning — OWASP 2026 defaults
ARGON2_MEMORY_COST=19
ARGON2_TIME_COST=2
ARGON2_PARALLELISM=1

# SMTP — Wave 13 (2026-06-16): owner descartou. Register cria user active direto.
# Quando SMTP voltar, adicionar SMTP_HOST/PORT/USER/PASS/FROM aqui.

# Observability
MIGRATION_USE_MOCK=false
LOG_LEVEL=info
NEXT_TELEMETRY_DISABLED=1
ENVEOF

    chmod 600 /etc/devportal-next/env
    chown appuser:appuser /etc/devportal-next/env
    echo
    echo \"=== /etc/devportal-next/env criado com chmod 600 ===\"
    ls -la /etc/devportal-next/env
  '"

echo
echo "✅ Env file criado na VM."
echo "Próximo: habilitar Cloud SQL Proxy + rodar deploy.sh."
