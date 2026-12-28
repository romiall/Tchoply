#!/usr/bin/env bash
# Tchoply — Installation clé en main d'une instance dédiée sur serveur Linux (Ubuntu / Debian)
# Prépare le répertoire d'exploitation, installe les timers systemd (sauvegarde quotidienne &
# test mensuel de restauration), puis exécute le provisionnement officiel en 6 étapes.
#
# Utilisation sur l'hôte Linux cible (en root ou sudo) :
#   INSTANCE_DIR=/opt/tchoply-instance ENV_FILE=/opt/tchoply-instance/.env \
#   bash infra/operations/deploy_linux_instance.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_SRC_DIR="$(cd "${SCRIPT_DIR}/../compose" && pwd)"
INSTANCE_DIR="${INSTANCE_DIR:-/opt/tchoply-instance}"
ENV_FILE="${ENV_FILE:-${INSTANCE_DIR}/.env}"
HA_MODE="${HA_MODE:-false}"
INSTALL_SYSTEMD_TIMERS="${INSTALL_SYSTEMD_TIMERS:-true}"

log() {
  printf '[%s] [deploy-linux] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

# 1. Pré-contrôles système
log "Vérification des prérequis Docker Engine & Docker Compose v2"
command -v docker >/dev/null 2>&1 || { echo "ERREUR : Docker Engine n'est pas installé." >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "ERREUR : Docker Compose v2 n'est pas disponible." >&2; exit 1; }
command -v curl >/dev/null 2>&1 || { echo "ERREUR : curl est requis." >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo "ERREUR : openssl est requis." >&2; exit 1; }

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERREUR : ${ENV_FILE} introuvable. Exécuter d'abord infra/operations/generate_instance_env.sh." >&2
  exit 1
fi
chmod 600 "${ENV_FILE}"

# 2. Copie des modèles Compose & scripts d'exploitation dans INSTANCE_DIR
log "Préparation du répertoire d'exploitation ${INSTANCE_DIR}"
mkdir -p "${INSTANCE_DIR}/operations"
cp "${COMPOSE_SRC_DIR}/docker-compose.base.yml" "${INSTANCE_DIR}/docker-compose.base.yml"
cp "${COMPOSE_SRC_DIR}/docker-compose.ha.override.yml" "${INSTANCE_DIR}/docker-compose.ha.override.yml"
cp "${COMPOSE_SRC_DIR}/Caddyfile" "${INSTANCE_DIR}/Caddyfile"
cp "${SCRIPT_DIR}/provision_instance.sh" \
   "${SCRIPT_DIR}/smoke_instance.sh" \
   "${SCRIPT_DIR}/backup_instance.sh" \
   "${SCRIPT_DIR}/restore_verify.sh" \
   "${SCRIPT_DIR}/upgrade_instance.sh" \
   "${SCRIPT_DIR}/rollback_instance.sh" \
   "${INSTANCE_DIR}/operations/"
chmod 750 "${INSTANCE_DIR}/operations/"*.sh

# 3. Validation syntaxique Compose avant démarrage
set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

if [[ "${HA_MODE}" == "true" ]]; then
  docker compose --env-file "${ENV_FILE}" \
    -f "${INSTANCE_DIR}/docker-compose.base.yml" \
    -f "${INSTANCE_DIR}/docker-compose.ha.override.yml" \
    config --quiet
else
  docker compose --env-file "${ENV_FILE}" \
    -f "${INSTANCE_DIR}/docker-compose.base.yml" \
    config --quiet
fi

# 4. Provisionnement reproductible en 6 étapes
log "Lancement du provisionnement 6 étapes pour ${INSTANCE_ID} (${TCHOP_RELEASE_TAG})"
COMPOSE_DIR="${INSTANCE_DIR}" ENV_FILE="${ENV_FILE}" HA_MODE="${HA_MODE}" \
  bash "${INSTANCE_DIR}/operations/provision_instance.sh"

# 5. Timers systemd de sauvegarde quotidienne chiffrée (02:00 UTC)
if [[ "${INSTALL_SYSTEMD_TIMERS}" == "true" ]] && command -v systemctl >/dev/null 2>&1 && [[ "$(id -u)" -eq 0 ]]; then
  UNIT_PREFIX="tchoply-${INSTANCE_ID}"
  log "Installation du timer systemd de sauvegarde quotidienne (${UNIT_PREFIX}-backup.timer)"

  cat > "/etc/systemd/system/${UNIT_PREFIX}-backup.service" <<EOF
[Unit]
Description=Tchoply (${INSTANCE_ID}) — Sauvegarde PostgreSQL chiffrée externalisée
After=docker.service

[Service]
Type=oneshot
Environment=COMPOSE_DIR=${INSTANCE_DIR}
Environment=ENV_FILE=${ENV_FILE}
ExecStart=/usr/bin/env bash ${INSTANCE_DIR}/operations/backup_instance.sh
EOF

  cat > "/etc/systemd/system/${UNIT_PREFIX}-backup.timer" <<EOF
[Unit]
Description=Exécution quotidienne de la sauvegarde chiffrée Tchoply (${INSTANCE_ID})

[Timer]
OnCalendar=*-*-* 02:00:00 UTC
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target
EOF

  systemctl daemon-reload
  systemctl enable --now "${UNIT_PREFIX}-backup.timer"
  log "Timer ${UNIT_PREFIX}-backup.timer activé."
else
  log "Installation systemd ignorée (non-root ou systemctl absent). Planifier backup_instance.sh via cron."
fi

log "Déploiement Linux de l'instance ${INSTANCE_ID} terminé."
log "Action post-installation obligatoire : se connecter sur https://${APP_DOMAIN}/login, changer le mot de passe admin, puis vider BOOTSTRAP_ADMIN_PASSWORD dans ${ENV_FILE} et redémarrer api."
