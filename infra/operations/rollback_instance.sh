#!/usr/bin/env bash
# Tchoply — Procédure de rollback vers une release OCI compatible N-1 (Doc 08 §6.3)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="${COMPOSE_DIR:-$(cd "${SCRIPT_DIR}/../compose" && pwd)}"
ENV_FILE="${ENV_FILE:-${COMPOSE_DIR}/.env}"
PREVIOUS_TAG="${1:-}"

if [[ -z "${PREVIOUS_TAG}" ]]; then
  echo "Usage : $0 <previous-release-tag>" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

COMPOSE_FILES=("-f" "${COMPOSE_DIR}/docker-compose.base.yml")
if [[ "${HA_MODE:-false}" == "true" ]]; then
  COMPOSE_FILES+=("-f" "${COMPOSE_DIR}/docker-compose.ha.override.yml")
fi

printf '[%s] [rollback] Retour arrière de l’instance %s vers %s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${INSTANCE_ID}" "${PREVIOUS_TAG}"

export TCHOP_RELEASE_TAG="${PREVIOUS_TAG}"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" pull
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" up -d

APP_URL="https://${APP_DOMAIN}" "${SCRIPT_DIR}/smoke_instance.sh"
printf '[%s] [rollback] Instance %s rétablie sur %s.\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${INSTANCE_ID}" "${PREVIOUS_TAG}"
