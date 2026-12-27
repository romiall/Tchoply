# Tchoply — Orchestrateur Windows PowerShell 5.1 pour exécuter la Gate V1 Core en conditions réelles
# Prérequis : Docker Desktop actif (WSL2 / Virtual Machine Platform activé).
$ErrorActionPreference = 'Stop'

Write-Host '=== 1. Vérification du moteur Docker ==='
docker info > $null 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Error "Docker Engine n'est pas joignable. Activez WSL2 / Virtual Machine Platform (wsl --install --no-distribution + redémarrage Windows) puis lancez Docker Desktop."
  exit 1
}

Write-Host '=== 2. Démarrage PostgreSQL 16 + Redis 7 + MinIO S3 ==='
docker compose -f infra/compose/docker-compose.gate.yml up -d
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '=== 3. Attente de la disponibilité de PostgreSQL ==='
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  docker compose -f infra/compose/docker-compose.gate.yml exec -T postgres pg_isready -U tchoply -d tchoply_gate > $null 2>&1
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $ready) { Write-Error 'PostgreSQL non prêt après 60s.'; exit 1 }

$env:NODE_ENV = 'development'
$env:INSTANCE_ID = 'gate-v1'
$env:API_HOST = '127.0.0.1'
$env:API_PORT = '4000'
$env:CORS_ALLOWED_ORIGINS = 'http://127.0.0.1:3000,http://localhost:3000'
$env:DATABASE_URL = 'postgresql://tchoply:tchoply_gate_password@127.0.0.1:5432/tchoply_gate?schema=public'
$env:REDIS_URL = 'redis://:tchoply_gate_redis@127.0.0.1:6379/0'
$env:SESSION_SECRET = 'tchoply-gate-v1-session-secret-min-32-chars-ok'
$env:CSRF_SECRET = 'tchoply-gate-v1-csrf-secret-min-32-chars-ok'
$env:S3_DRIVER = 's3'
$env:S3_ENDPOINT = 'http://127.0.0.1:9000'
$env:S3_REGION = 'us-east-1'
$env:S3_BUCKET = 'tchoply-gate'
$env:S3_ACCESS_KEY_ID = 'tchoply_minio_admin'
$env:S3_SECRET_ACCESS_KEY = 'tchoply_minio_password'
$env:S3_FORCE_PATH_STYLE = 'true'
$env:META_APP_SECRET = 'gate-meta-app-secret-2026'
$env:META_VERIFY_TOKEN = 'gate-meta-verify-2026'
$env:BOOTSTRAP_ADMIN_EMAIL = 'admin@gate.invalid'
$env:BOOTSTRAP_ADMIN_PASSWORD = 'AdminGatePass!2026'
$env:BOOTSTRAP_ADMIN_NAME = 'Admin Gate V1'

Write-Host '=== 4. Déploiement des migrations Prisma (J0..J4) ==='
npx.cmd prisma migrate deploy --schema=apps/api/prisma/schema.prisma
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '=== 5. Exécution double du seed idempotent ==='
npx.cmd tsx apps/api/prisma/seed.ts
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npx.cmd tsx apps/api/prisma/seed.ts
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '=== 6. Démarrage de l API Tchoply réelle ==='
$apiProc = Start-Process -FilePath 'node' -ArgumentList 'apps/api/dist/main.js' -PassThru -NoNewWindow
try {
  $apiUp = $false
  for ($i = 0; $i -lt 30; $i++) {
    try {
      $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/health/live' -UseBasicParsing -TimeoutSec 2
      if ($resp.StatusCode -eq 200) { $apiUp = $true; break }
    } catch {}
    Start-Sleep -Seconds 1
  }
  if (-not $apiUp) { Write-Error 'API non démarrée sur :4000.'; exit 1 }

  Write-Host '=== 7. Exécution du scénario E2E-CORE-01 ==='
  node infra/operations/run_gate_v1_core.mjs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  if ($apiProc -and -not $apiProc.HasExited) {
    Stop-Process -Id $apiProc.Id -Force
  }
}

Write-Host '=== GATE V1 CORE VALIDÉE AVEC SUCCÈS ==='
