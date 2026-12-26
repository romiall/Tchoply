#!/usr/bin/env bash
# Tchoply — Provisionnement reproductible d'une instance dédiée en 6 étapes
# Références : Architecture v0.4 §15.2 | QA, Security & Deployment Plan v1.0 §6.2
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_DIR="${COMPOSE_DIR:-$(cd "${SCRIPT_DIR}/../compose" && pwd)}"
ENV_FILE="${ENV_FILE:-${COMPOSE_DIR}/.env}"
COMPOSE_FILES=("-f" "${COMPOSE_DIR}/docker-compose.base.yml")

if [[ "${HA_MODE:-false}" == "true" ]]; then
  COMPOSE_FILES+=("-f" "${COMPOSE_DIR}/docker-compose.ha.override.yml")
fi

log() {
  printf '[%s] [provision] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

# Étape 1 — Préparer et valider l'environnement
log "Étape 1/6 — Vérification du fichier d'environnement et des variables obligatoires"
if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERREUR : fichier ${ENV_FILE} introuvable. Copier .env.example et renseigner les secrets dédiés." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

required_vars=(
  INSTANCE_ID TCHOP_RELEASE_TAG APP_DOMAIN
  SESSION_SECRET CSRF_SECRET
  S3_ENDPOINT S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY
)
for var_name in "${required_vars[@]}"; do
  if [[ -z "${!var_name:-}" || "${!var_name}" == REMPLACER_* ]]; then
    echo "ERREUR : variable obligatoire non configurée : ${var_name}" >&2
    exit 1
  fi
done

# Étape 2 — Déployer le socle OCI versionné
log "Étape 2/6 — Tirage des images OCI release ${TCHOP_RELEASE_TAG} et démarrage des services"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" pull
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" up -d

# Étape 3 — Initialiser la base de données (migrations Prisma versionnées)
log "Étape 3/6 — Application des migrations Prisma sur la base dédiée"
docker compose --env-file "${ENV_FILE}" "${COMPOSE_FILES[@]}" exec -T api \
  npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma

# Étape 4 — Configuration métier initiale (via back-office / API d'instance)
log "Étape 4/6 — Base initialisée. Renseigner les paramètres entreprise (devise, zones, rôles, modules) via l'interface d'administration."

# Étape 5 — Vérification des connexions externes (/health/ready)
log "Étape 5/6 — Contrôle de connectivité PostgreSQL, Redis et S3"
APP_URL="https://${APP_DOMAIN}" "${SCRIPT_DIR}/smoke_instance.sh"

# Étape 6 — Sauvegarde initiale de référence
log "Étape 6/6 — Exécution de la sauvegarde chiffrée initiale"
ENV_FILE="${ENV_FILE}" "${SCRIPT_DIR}/backup_instance.sh"

log "Provisionnement de l'instance ${INSTANCE_ID} terminé avec succès (release ${TCHOP_RELEASE_TAG})."
