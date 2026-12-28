#!/usr/bin/env bash
# Tchoply — Mise à jour contrôlée d'une instance dédiée (Doc 08 §6.3, NFR-MNT-004/005)
# Sauvegarde préalable obligatoire -> arrêt worker -> prisma migrate deploy -> redémarrage -> smoke tests
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="${COMPOSE_DIR:-$(cd "${SCRIPT_DIR}/../compose" && pwd)}"
ENV_FILE="${ENV_FILE:-${COMPOSE_DIR}/.env}"
TARGET_TAG="${1:-}"

if [[ -z "${TARGET_TAG}" ]]; then
  echo "Usage : $0 <vX.Y.Z>" >&2
  exit 1
fi

log() {
  printf '[%s] [upgrade] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

COMPOSE_FILES=("-f" "${COMPOSE_DIR}/docker-compose.base.yml")
if [[ "${HA_MODE:-false}" == "true" ]]; then
  COMPOSE_FILES+=("-f" "${COMPOSE_DIR}/docker-compose.ha.override.yml")
fi

# 1. Pré-contrôle espace disque >= 25 % libre
avail_pct="$(df --output=pcent "${COMPOSE_DIR}" | tail -n 1 | tr -dc '0-9')"
if [[ -n "${avail_pct}" && "${avail_pct}" -gt 75 ]]; then
  echo "ERREUR : espace disque occupé (${avail_pct} %) supérieur au seuil autorisé (75 %)." >&2
  exit 1
fi

# 2. Sauvegarde chiffrée préalable obligatoire
log "Sauvegarde préalable obligatoire avant passage de ${TCHOP_RELEASE_TAG} vers ${TARGET_TAG}"
ENV_FILE="${ENV_FILE}" "${SCRIPT_DIR}/backup_instance.sh"

# 3. Mise à jour du tag de release et arrêt propre du worker avant migration
log "Arrêt propre du worker avant application des migrations"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" stop worker

export TCHOP_RELEASE_TAG="${TARGET_TAG}"
log "Tirage des images OCI ${TARGET_TAG}"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" pull

log "Application des migrations Prisma et synchronisation idempotente du socle"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" run --rm --no-deps api \
  npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" run --rm --no-deps api \
  node apps/api/dist/run-seed.js

log "Redémarrage complet des services sur ${TARGET_TAG}"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" up -d

# 4. Smoke tests post-déploiement
log "Exécution des smoke tests post-mise à jour"
APP_URL="https://${APP_DOMAIN}" "${SCRIPT_DIR}/smoke_instance.sh"

log "Mise à jour réussie vers ${TARGET_TAG}. Mettre à jour TCHOP_RELEASE_TAG=${TARGET_TAG} dans ${ENV_FILE}."
