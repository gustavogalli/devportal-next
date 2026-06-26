#!/usr/bin/env bash
# Safety checks for HML deploy helper scripts.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT_DIR="$(cd "$DEPLOY_DIR/.." && pwd)"

PASS=0
FAIL=0

assert() {
  local description="$1"
  shift
  if eval "$@"; then
    echo "  ✓ $description"
    PASS=$((PASS + 1))
  else
    echo "  ✗ $description"
    FAIL=$((FAIL + 1))
  fi
}

echo "=== Deploy safety self-test ==="

assert "deploy e env example nao apontam para projetos Apigee fora de HML" \
  "! grep -R -E 'prj-apigee-diag-(prd|dev)' '$SCRIPT_DIR' '$ROOT_DIR/deploy/README.md' '$ROOT_DIR/.env.example'"

assert "runtime Next nao contem hosts/projetos operacionais fora de HML" \
  "! grep -R -E 'prj-apigee-diag-(prd|dev)|portal-desenvolvedor-01-dev|api-gateway-01-dev' '$ROOT_DIR/src' '$ROOT_DIR/next.config.ts'"

assert "env-template bloqueia projeto fora de HML" \
  "grep -q 'somente o projeto HML prj-apigee-diag-hml' '$SCRIPT_DIR/env-template.sh'"

assert "env-template bloqueia Apigee org fora de HML" \
  "grep -q 'APIGEE_ORG deve ser confirmado como prj-apigee-diag-hml' '$SCRIPT_DIR/env-template.sh'"

assert "env-template bloqueia Apigee env fora de HML" \
  "grep -q 'somente APIGEE_ENV=hml' '$SCRIPT_DIR/env-template.sh'"

assert "README usa database devportal no exemplo HML" \
  "grep -q '127.0.0.1:3306/devportal' '$ROOT_DIR/deploy/README.md'"

assert "README rollback referencia backups .previous criados pelo deploy.sh" \
  "grep -q 'devportal-next.previous' '$ROOT_DIR/deploy/README.md'"

echo
echo "Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -gt 0 ]]; then
  exit 1
fi
echo "✅ Deploy safety self-test OK"
