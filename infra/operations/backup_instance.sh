#!/usr/bin/env bash
# Tchoply — Sauvegarde PostgreSQL chiffrée et externalisée par instance (NFR-BCK-001, Doc 08 §6.4)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="${COMPOSE_DIR:-$(cd "${SCRIPT_DIR}/../compose" && pwd)}"
ENV_FILE="${ENV_FILE:-${COMPOSE_DIR}/.env}"
BACKUP_WORKDIR="${BACKUP_WORKDIR:-/tmp/tchoply-backups}"

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

: "${INSTANCE_ID:?INSTANCE_ID requis}"
: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE requis}"

mkdir -p "${BACKUP_WORKDIR}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BASE_NAME="${INSTANCE_ID}_${TCHOP_RELEASE_TAG:-unknown}_${TIMESTAMP}"
DUMP_ENC="${BACKUP_WORKDIR}/${BASE_NAME}.sql.gz.enc"
CHECKSUM_FILE="${DUMP_ENC}.sha256"

printf '[%s] [backup] Export et chiffrement AES-256-CBC/PBKDF2 pour %s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${INSTANCE_ID}"

docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_DIR}/docker-compose.base.yml" exec -T postgres \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --no-owner --no-privileges \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_ENCRYPTION_PASSPHRASE -out "${DUMP_ENC}"

sha256sum "${DUMP_ENC}" > "${CHECKSUM_FILE}"

if [[ -n "${BACKUP_S3_URI:-}" ]] && command -v aws >/dev/null 2>&1; then
  printf '[%s] [backup] Externalisation vers %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${BACKUP_S3_URI}"
  aws --endpoint-url "${S3_ENDPOINT}" s3 cp "${DUMP_ENC}" "${BACKUP_S3_URI}/${BASE_NAME}.sql.gz.enc"
  aws --endpoint-url "${S3_ENDPOINT}" s3 cp "${CHECKSUM_FILE}" "${BACKUP_S3_URI}/${BASE_NAME}.sql.gz.enc.sha256"
  rm -f "${DUMP_ENC}" "${CHECKSUM_FILE}"
else
  printf '[%s] [backup] Archive chiffrée générée localement : %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${DUMP_ENC}"
fi
