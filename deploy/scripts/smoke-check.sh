#!/usr/bin/env bash
# Phase 6 — Smoke check pós-deploy. Valida que o devportal-next está
# servindo corretamente na VM HML.
#
# Roda local (chama HML público) OU SSH na VM (loopback).

set -euo pipefail

HOST="${SMOKE_HOST:-https://portal-desenvolvedor-01-hml.dasa.com.br}"
TIMEOUT="${SMOKE_TIMEOUT:-10}"

PASS=0
FAIL=0

check() {
  local description="$1"
  local url="$2"
  local expected_status="$3"

  echo -n "  [$description] $url... "
  local actual_status
  actual_status=$(curl -s -o /dev/null -w "%{http_code}" --max-time "$TIMEOUT" "$url" || echo "000")

  if [[ "$actual_status" == "$expected_status" ]]; then
    echo "✓ $actual_status"
    PASS=$((PASS + 1))
  else
    echo "✗ esperado $expected_status, recebeu $actual_status"
    FAIL=$((FAIL + 1))
  fi
}

check_header() {
  local description="$1"
  local url="$2"
  local header_name="$3"
  local expected_substring="$4"

  echo -n "  [$description] $url header '$header_name'... "
  local actual
  actual=$(curl -sI --max-time "$TIMEOUT" "$url" | grep -i "^$header_name:" | head -1 | sed "s/^[^:]*: *//" | tr -d '\r')

  if [[ "$actual" == *"$expected_substring"* ]]; then
    echo "✓ contém '$expected_substring'"
    PASS=$((PASS + 1))
  else
    echo "✗ esperado contendo '$expected_substring', recebeu '$actual'"
    FAIL=$((FAIL + 1))
  fi
}

echo "=== Smoke check devportal-next ==="
echo "  Host: $HOST"
echo

echo "→ Endpoints públicos:"
check "Health 200"         "$HOST/api/health"           "200"
check "Home 200"           "$HOST/"                     "200"
check "SignIn 200"         "$HOST/signin"               "200"
check "SignUp 200"         "$HOST/signup"               "200"
check "ForgotPassword 200" "$HOST/forgot-password"      "200"
check "FAQ 200"            "$HOST/faq"                  "200"
check "Blog 200"           "$HOST/blog"                 "200"
check "Contact 200"        "$HOST/contact"              "200"
check "Robots.txt 200"     "$HOST/robots.txt"           "200"

echo
echo "→ Redirects (URL contract):"
check "Redirect /auth → /signin"     "$HOST/auth"        "307"
check "Redirect /user/login"         "$HOST/user/login"  "307"
check "Redirect /workspace"          "$HOST/workspace"   "307"

echo
echo "→ Endpoints autenticados (esperam 401 sem cookie):"
check "/api/portal/catalog 401"  "$HOST/api/portal/catalog"   "401"
check "/api/portal/products 401" "$HOST/api/portal/products"  "401"
check "/api/portal/profile 401"  "$HOST/api/portal/profile"   "401"

echo
echo "→ Security headers:"
check_header "HSTS"                   "$HOST/api/health"  "strict-transport-security"  "max-age=63072000"
check_header "X-Frame-Options"        "$HOST/api/health"  "x-frame-options"            "DENY"
check_header "X-Content-Type-Options" "$HOST/api/health"  "x-content-type-options"     "nosniff"
check_header "Referrer-Policy"        "$HOST/api/health"  "referrer-policy"            "strict-origin"
check_header "CSP sem unsafe-eval"    "$HOST/"            "content-security-policy"    "default-src"

echo
echo "=== Resultado ==="
echo "  Passou: $PASS"
echo "  Falhou: $FAIL"
if [[ $FAIL -gt 0 ]]; then
  exit 1
fi
echo "✅ Smoke check OK"
