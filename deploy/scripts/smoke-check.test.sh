#!/usr/bin/env bash
# Phase 6 — Self-test do smoke-check.sh.
# Valida que o script tem syntax válido e funções esperadas.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SMOKE_SCRIPT="$SCRIPT_DIR/smoke-check.sh"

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

echo "=== Self-test smoke-check.sh ==="

assert "script existe + executável" "test -x '$SMOKE_SCRIPT'"
assert "sintaxe bash válida" "bash -n '$SMOKE_SCRIPT'"
assert "define função check()" "grep -q '^check()' '$SMOKE_SCRIPT'"
assert "define função check_header()" "grep -q '^check_header()' '$SMOKE_SCRIPT'"
assert "verifica /api/health" "grep -q '/api/health' '$SMOKE_SCRIPT'"
assert "verifica security headers" "grep -q 'strict-transport-security' '$SMOKE_SCRIPT'"
assert "verifica redirects" "grep -q '/user/login' '$SMOKE_SCRIPT'"
assert "exit code 1 em falha" "grep -q 'exit 1' '$SMOKE_SCRIPT'"

echo
echo "Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -gt 0 ]]; then
  exit 1
fi
echo "✅ Self-test smoke-check OK"
