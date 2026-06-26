#!/usr/bin/env bash
# Phase 6 — Deploy script para devportal-next na VM HML.
# Roda LOCAL (não na VM). rsync standalone bundle → VM + reload systemd.
#
# Pre-req local:
#   - gcloud auth login + projeto prj-apigee-diag-hml
#   - npm run build (gera .next/standalone)
#
# Pre-req VM:
#   - systemd unit /etc/systemd/system/devportal-next.service instalado
#   - /opt/devportal-next dir + appuser owner
#   - /etc/devportal-next/env com secrets

set -euo pipefail

# --- Configuração ---
PROJECT="${GCP_PROJECT:-prj-apigee-diag-hml}"
ZONE="${GCP_ZONE:-us-central1-a}"
VM="${VM_NAME:-linux-apigee-portal-drupal-hml-001}"
TARGET_DIR="/opt/devportal-next"
SYSTEMD_UNIT="devportal-next"
# DEPLOY_YES=1 (env) ou primeiro arg --yes pula o read prompt (uso em CI/automação).
DEPLOY_YES="${DEPLOY_YES:-}"
if [[ "${1:-}" == "--yes" || "${1:-}" == "-y" ]]; then
  DEPLOY_YES=1
fi

# --- Banner ---
echo "=== Deploy devportal-next → VM HML ==="
echo "  Project: $PROJECT"
echo "  VM:      $VM ($ZONE)"
echo "  Target:  $TARGET_DIR"
echo

# --- Pre-flight checks ---
if [[ ! -d ".next/standalone" ]]; then
  echo "ERRO: .next/standalone não existe. Rode 'npm run build' primeiro." >&2
  exit 1
fi

if ! command -v gcloud >/dev/null 2>&1; then
  echo "ERRO: gcloud CLI não instalado." >&2
  exit 1
fi

# --- Confirm before push (safety) ---
echo "Build summary:"
du -sh .next/standalone .next/static public 2>/dev/null | sed 's/^/  /'
echo

if [[ -z "$DEPLOY_YES" ]]; then
  read -p "Confirmar deploy para $VM? [y/N]: " confirm
  if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
    echo "Deploy abortado."
    exit 0
  fi
else
  echo "DEPLOY_YES=1 — pulando confirmação interativa."
fi

# --- 1. Rsync standalone bundle (staging em /opt — mesma filesystem que target) ---
# Big review CRITICAL-05 fix (2026-06-16): staging em /opt ao invés de /tmp.
# `mv` é atomic APENAS within same filesystem. /opt → /opt = atomic.
# /tmp → /opt em algumas VMs vira copy+delete (não atomic) e race em restart.
echo "==> Copiando .next/standalone para VM..."
STAGING_SUFFIX="staging-$(date +%s)"
gcloud compute scp \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  --recurse \
  .next/standalone \
  ".next/static" \
  public \
  package.json \
  "$VM:/tmp/devportal-next-staging"

# --- 2. Atomic swap on VM via SSH + sudo (mesma filesystem /opt) ---
echo "==> Atomic swap + restart systemd..."
gcloud compute ssh \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$VM" \
  --command "sudo bash -lc '
    set -euo pipefail
    # Stage em /opt (mesma filesystem que /opt/devportal-next — garante atomic mv).
    STAGING=/opt/devportal-next.$STAGING_SUFFIX
    mkdir -p \$STAGING/.next
    cp -r /tmp/devportal-next-staging/standalone/* \$STAGING/
    cp -r /tmp/devportal-next-staging/static \$STAGING/.next/static
    cp -r /tmp/devportal-next-staging/public \$STAGING/public
    chown -R appuser:appuser \$STAGING
    rm -rf /tmp/devportal-next-staging

    # Stop service ANTES do swap para evitar race.
    systemctl stop $SYSTEMD_UNIT || true

    # Cleanup de .previous-* antigos (>7 dias) para não acumular disco.
    # \* escape para evitar glob expansion no shell local (que esta dentro do --command "...").
    find /opt -maxdepth 1 -name devportal-next.previous-\* -mtime +7 -exec rm -rf {} + 2>/dev/null || true

    # Atomic swap (mesma filesystem /opt).
    if [ -d $TARGET_DIR ]; then
      mv $TARGET_DIR $TARGET_DIR.previous-\$(date +%s)
    fi
    mv \$STAGING $TARGET_DIR

    # Start service + falha rápida se não ficou active (D4 fix).
    # \" para escapar double quotes dentro do --command "..." outer.
    systemctl start $SYSTEMD_UNIT
    sleep 3
    if ! systemctl is-active --quiet $SYSTEMD_UNIT; then
      echo \"ERRO: $SYSTEMD_UNIT nao ficou active apos start. Logs recentes:\" >&2
      journalctl -u $SYSTEMD_UNIT -n 40 --no-pager >&2
      exit 1
    fi
    systemctl status $SYSTEMD_UNIT --no-pager | head -15
  '"

# --- 3. Smoke check ---
echo "==> Smoke check / health endpoint..."
sleep 5
gcloud compute ssh \
  --project "$PROJECT" \
  --zone "$ZONE" \
  --tunnel-through-iap \
  "$VM" \
  --command "curl -sf http://127.0.0.1:3000/api/health" || {
    echo "ERRO: smoke check falhou. Verificar journalctl -u devportal-next" >&2
    exit 2
  }

echo
echo "✅ Deploy completo. Verificar via Nginx pública:"
echo "   curl -I https://portal-desenvolvedor-01-hml.dasa.com.br/api/health"
