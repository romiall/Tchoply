#!/usr/bin/env bash
# Tchoply — Smoke tests automatisés post-provisionnement / post-déploiement (Doc 08 §6.2)
set -euo pipefail

APP_URL="${APP_URL:?APP_URL est obligatoire (ex. https://app.entreprise.invalid)}"
APP_URL="${APP_URL%/}"

check_http() {
  local label="$1"
  local url="$2"
  local expected_code="$3"
  local actual_code
  actual_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "${url}")"
  if [[ "${actual_code}" != "${expected_code}" ]]; then
    echo "FAIL [${label}] ${url} -> HTTP ${actual_code} (attendu ${expected_code})" >&2
    exit 1
  fi
  echo "PASS [${label}] ${url} -> HTTP ${actual_code}"
}

check_http "API Liveness" "${APP_URL}/health/live" "200"
check_http "API Readiness (PG+Redis+S3)" "${APP_URL}/health/ready" "200"
check_http "Web Shell" "${APP_URL}/" "200"
check_http "Media Fail-Closed (non authentifié)" "${APP_URL}/api/v1/media/00000000-0000-0000-0000-000000000000/signed-url" "401"

HEADERS="$(curl -sSI --max-time 10 "${APP_URL}/health/live")"
echo "${HEADERS}" | grep -qi "x-correlation-id:" || { echo "FAIL [Correlation ID manquant]" >&2; exit 1; }
echo "PASS [Correlation ID présent]"
echo "Smoke tests Tchoply terminés avec succès."
