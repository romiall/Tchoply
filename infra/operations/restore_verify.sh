#!/usr/bin/env bash
# Tchoply — Test de restauration sur base isolée et mesure RTO (NFR-BCK-002/003, Doc 08 §6.4)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="${COMPOSE_DIR:-$(cd "${SCRIPT_DIR}/../compose" && pwd)}"
ENV_FILE="${ENV_FILE:-${COMPOSE_DIR}/.env}"
ENCRYPTED_ARCHIVE="${1:-}"

if [[ -z "${ENCRYPTED_ARCHIVE}" || ! -f "${ENCRYPTED_ARCHIVE}" ]]; then
  echo "Usage : $0 <chemin-vers-archive.sql.gz.enc>" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE requis}"

VERIFY_DB="tchoply_restore_verify_$(date -u +%s)"
START_TS="$(date +%s)"

cleanup() {
  docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_DIR}/docker-compose.base.yml" exec -T postgres \
    psql -U "${POSTGRES_USER}" -d postgres -c "DROP DATABASE IF EXISTS ${VERIFY_DB};" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if [[ -f "${ENCRYPTED_ARCHIVE}.sha256" ]]; then
  sha256sum -c "${ENCRYPTED_ARCHIVE}.sha256"
fi

docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_DIR}/docker-compose.base.yml" exec -T postgres \
  psql -U "${POSTGRES_USER}" -d postgres -c "CREATE DATABASE ${VERIFY_DB};"

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_ENCRYPTION_PASSPHRASE -in "${ENCRYPTED_ARCHIVE}" \
  | gunzip -c \
  | docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_DIR}/docker-compose.base.yml" exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${VERIFY_DB}" >/dev/null

TABLE_COUNT="$(docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_DIR}/docker-compose.base.yml" exec -T postgres \
  psql -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';" -U "${POSTGRES_USER}" -d "${VERIFY_DB}")"

END_TS="$(date +%s)"
ELAPSED=$((END_TS - START_TS))

printf '[%s] [restore-verify] PASS — instance=%s tables=%s rto_mesure=%ss\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${INSTANCE_ID}" "${TABLE_COUNT}" "${ELAPSED}"
