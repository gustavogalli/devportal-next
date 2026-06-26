#!/usr/bin/env bash
# Phase 6 — Full pipeline: build local + setup VM (se primeira vez) + env + deploy + smoke.
#
# Uso:
#   ./deploy/scripts/full-deploy.sh           # primeira vez (com setup-vm)
#   ./deploy/scripts/full-deploy.sh --skip-setup  # releases subsequentes
#
# Pre-req:
#   - gcloud auth login com permissions IAP SSH + compute admin na VM HML
#   - cd no root do devportal-next/

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

SKIP_SETUP=false
SKIP_ENV=false
SKIP_SMOKE=false
for arg in "$@"; do
  case "$arg" in
    --skip-setup) SKIP_SETUP=true ;;
    --skip-env) SKIP_ENV=true ;;
    --skip-smoke) SKIP_SMOKE=true ;;
  esac
done

echo "===== FULL DEPLOY devportal-next → VM HML ====="
echo "  Skip setup: $SKIP_SETUP"
echo "  Skip env:   $SKIP_ENV"
echo "  Skip smoke: $SKIP_SMOKE"
echo

# Step 1 — Gates locais (NÃO deploy se quebrado)
echo "==> 1/6 — Local gates (typecheck + lint + test)"
npm run typecheck
npm run lint
npm run test

# Step 2 — Build standalone
echo "==> 2/6 — Build production standalone"
npm run build
du -sh .next/standalone .next/static public 2>&1 | sed 's/^/  /'

# Step 3 — Setup VM one-time (skippable em releases)
if [[ "$SKIP_SETUP" != "true" ]]; then
  echo "==> 3/6 — Setup VM one-time (appuser + Node + Cloud SQL Proxy + systemd + Nginx)"
  bash "$SCRIPT_DIR/setup-vm.sh"
else
  echo "==> 3/6 — Setup VM SKIPPED"
fi

# Step 4 — Env file (skippable se já populado)
if [[ "$SKIP_ENV" != "true" ]]; then
  echo "==> 4/6 — Generate /etc/devportal-next/env"
  bash "$SCRIPT_DIR/env-template.sh"
else
  echo "==> 4/6 — Env file SKIPPED"
fi

# Step 5 — Deploy (rsync + restart systemd)
echo "==> 5/6 — Deploy standalone bundle"
bash "$SCRIPT_DIR/deploy.sh"

# Step 6 — Smoke check
if [[ "$SKIP_SMOKE" != "true" ]]; then
  echo "==> 6/6 — Smoke check pós-deploy"
  bash "$SCRIPT_DIR/smoke-check.sh"
else
  echo "==> 6/6 — Smoke check SKIPPED"
fi

echo
echo "===== ✅ FULL DEPLOY COMPLETO ====="
echo "Verificar:"
echo "  curl -sI https://portal-desenvolvedor-01-hml.dasa.com.br/api/health"
echo "  journalctl -u devportal-next -f  (via SSH na VM)"
