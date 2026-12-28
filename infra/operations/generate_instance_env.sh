#!/usr/bin/env bash
# Tchoply — Générateur sécurisé de fichier .env d'instance dédiée (EP-16 / ADR-0001)
# Génère automatiquement tous les secrets cryptographiques uniques sans valeur par défaut faible.
# Utilisation :
#   APP_DOMAIN=app.client.invalid INSTANCE_ID=client-prod \
#   S3_ENDPOINT=https://s3.fournisseur.invalid S3_BUCKET=client-media \
#   S3_ACCESS_KEY_ID=xxx S3_SECRET_ACCESS_KEY=yyy \
#   BOOTSTRAP_ADMIN_EMAIL=admin@client.invalid \
#   bash infra/operations/generate_instance_env.sh /opt/tchoply-instance/.env
set -euo pipefail

OUTPUT_ENV="${1:-.env}"
INSTANCE_ID="${INSTANCE_ID:?INSTANCE_ID est obligatoire (minuscules alphanumériques, ex. client-alpha)}"
APP_DOMAIN="${APP_DOMAIN:?APP_DOMAIN est obligatoire (ex. app.entreprise.invalid)}"
APP_PUBLIC_NAME="${APP_PUBLIC_NAME:-Tchoply}"
TCHOP_REGISTRY="${TCHOP_REGISTRY:-ghcr.io/romiall}"
TCHOP_RELEASE_TAG="${TCHOP_RELEASE_TAG:-v1.0.0}"
HA_MODE="${HA_MODE:-false}"

S3_ENDPOINT="${S3_ENDPOINT:?S3_ENDPOINT est obligatoire}"
S3_REGION="${S3_REGION:-auto}"
S3_BUCKET="${S3_BUCKET:?S3_BUCKET est obligatoire}"
S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:?S3_ACCESS_KEY_ID est obligatoire}"
S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:?S3_SECRET_ACCESS_KEY est obligatoire}"
BACKUP_S3_URI="${BACKUP_S3_URI:-s3://${S3_BUCKET}-backups/postgres}"

BOOTSTRAP_ADMIN_EMAIL="${BOOTSTRAP_ADMIN_EMAIL:?BOOTSTRAP_ADMIN_EMAIL est obligatoire}"
BOOTSTRAP_ADMIN_NAME="${BOOTSTRAP_ADMIN_NAME:-Administrateur}"

if [[ ! "${INSTANCE_ID}" =~ ^[a-z0-9][a-z0-9_-]{1,63}$ ]]; then
  echo "ERREUR : INSTANCE_ID invalide (${INSTANCE_ID}). Utiliser uniquement [a-z0-9_-]." >&2
  exit 1
fi

gen_secret() {
  local bytes="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "${bytes}"
  else
    node -e "process.stdout.write(require('node:crypto').randomBytes(${bytes}).toString('hex'))"
  fi
}

POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(gen_secret 24)}"
REDIS_PASSWORD="${REDIS_PASSWORD:-$(gen_secret 24)}"
SESSION_SECRET="${SESSION_SECRET:-$(gen_secret 32)}"
CSRF_SECRET="${CSRF_SECRET:-$(gen_secret 32)}"
BACKUP_ENCRYPTION_PASSPHRASE="${BACKUP_ENCRYPTION_PASSPHRASE:-$(gen_secret 32)}"
BOOTSTRAP_ADMIN_PASSWORD="${BOOTSTRAP_ADMIN_PASSWORD:-Tmp!$(gen_secret 12)}"

umask 077
mkdir -p "$(dirname "${OUTPUT_ENV}")"

cat > "${OUTPUT_ENV}" <<EOF
# ==============================================================================
# Tchoply — Configuration d'instance dédiée générée automatiquement
# Date UTC : $(date -u +%Y-%m-%dT%H:%M:%SZ)
# ATTENTION : fichier confidentiel (chmod 600), ne jamais commiter dans Git.
# ==============================================================================

INSTANCE_ID=${INSTANCE_ID}
TCHOP_REGISTRY=${TCHOP_REGISTRY}
TCHOP_RELEASE_TAG=${TCHOP_RELEASE_TAG}
APP_DOMAIN=${APP_DOMAIN}
APP_PUBLIC_NAME=${APP_PUBLIC_NAME}
LOG_LEVEL=info

# --- PostgreSQL & Redis isolés (Palier Standard) ---
POSTGRES_DB=tchoply_${INSTANCE_ID//-/_}
POSTGRES_USER=tchoply_${INSTANCE_ID//-/_}
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
REDIS_PASSWORD=${REDIS_PASSWORD}

# --- Palier Haute Disponibilité (renseigner si HA_MODE=true) ---
EXTERNAL_DATABASE_URL=${EXTERNAL_DATABASE_URL:-}
EXTERNAL_REDIS_URL=${EXTERNAL_REDIS_URL:-}

# --- Sécurité sessions & CSRF (>= 64 caractères hex) ---
SESSION_SECRET=${SESSION_SECRET}
CSRF_SECRET=${CSRF_SECRET}

# --- Administrateur initial (vider BOOTSTRAP_ADMIN_PASSWORD après 1ère connexion) ---
BOOTSTRAP_ADMIN_EMAIL=${BOOTSTRAP_ADMIN_EMAIL}
BOOTSTRAP_ADMIN_PASSWORD=${BOOTSTRAP_ADMIN_PASSWORD}
BOOTSTRAP_ADMIN_NAME=${BOOTSTRAP_ADMIN_NAME}

# --- Stockage objet privé compatible S3 ---
S3_ENDPOINT=${S3_ENDPOINT}
S3_REGION=${S3_REGION}
S3_BUCKET=${S3_BUCKET}
S3_ACCESS_KEY_ID=${S3_ACCESS_KEY_ID}
S3_SECRET_ACCESS_KEY=${S3_SECRET_ACCESS_KEY}
S3_FORCE_PATH_STYLE=true
S3_SIGNED_URL_TTL_SECONDS=180

# --- Intégration Meta WhatsApp Cloud API (renseigner lors de l'activation canal) ---
META_VERIFY_TOKEN=${META_VERIFY_TOKEN:-$(gen_secret 16)}
META_APP_SECRET=${META_APP_SECRET:-}
META_ACCESS_TOKEN=${META_ACCESS_TOKEN:-}

# --- Fournisseur IA (clé dédiée à l'instance — optionnel) ---
AI_PROVIDER_API_KEY=${AI_PROVIDER_API_KEY:-}
AI_PROVIDER_BASE_URL=${AI_PROVIDER_BASE_URL:-}

# --- Sauvegardes chiffrées externalisées (CONSERVER LA PASSPHRASE HORS SERVEUR) ---
BACKUP_ENCRYPTION_PASSPHRASE=${BACKUP_ENCRYPTION_PASSPHRASE}
BACKUP_S3_URI=${BACKUP_S3_URI}

# --- Dimensionnement Worker ---
WORKER_CONCURRENCY=5
EOF

chmod 600 "${OUTPUT_ENV}"
printf '[generate-env] Fichier %s généré avec permissions 600 pour %s (%s).\n' "${OUTPUT_ENV}" "${INSTANCE_ID}" "${APP_DOMAIN}"
printf '[generate-env] IMPORTANT : sauvegarder BACKUP_ENCRYPTION_PASSPHRASE dans votre coffre externe et changer le mot de passe administrateur initial.\n'
