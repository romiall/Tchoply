#!/usr/bin/env node
/**
 * Tchoply — Répétition générale locale du déploiement complet d'une instance dédiée v1.0.0 (Volet 1).
 * Valide de bout en bout les 3 processus applicatifs simultanés (API + Worker BullMQ + Web Standalone)
 * contre PostgreSQL 16, Redis 7 et MinIO S3, puis l'initialisation métier et la sauvegarde initiale.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { CreateBucketCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const PG_CONTAINER = process.env.J6_PG_CONTAINER ?? 'tchoply-gate-v1-postgres-1';
const PG_SUPERUSER = process.env.J6_PG_SUPERUSER ?? 'tchoply';
const S3_ENDPOINT = process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9000';
const S3_ACCESS_KEY = process.env.S3_ACCESS_KEY_ID ?? 'tchoply_minio_admin';
const S3_SECRET_KEY = process.env.S3_SECRET_ACCESS_KEY ?? 'tchoply_minio_password';

const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY }
});

function dockerExecPg(args) {
  return execFileSync('docker', ['exec', '-i', PG_CONTAINER, ...args], {
    maxBuffer: 64 * 1024 * 1024
  });
}

function psqlQuery(db, sql) {
  return dockerExecPg(['psql', '-v', 'ON_ERROR_STOP=1', '-U', PG_SUPERUSER, '-d', db, '-tAc', sql])
    .toString('utf8')
    .trim();
}

async function ensureBucket(bucket) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  }
}

async function waitForHttp(url, timeoutMs = 35000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // en attente
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Endpoint ${url} indisponible après ${timeoutMs} ms`);
}

async function main() {
  const suffix = Date.now().toString().slice(-6);
  const dbName = `tchoply_rehearsal_${suffix}`;
  const mediaBucket = `tchoply-rehearsal-media-${suffix}`;
  const backupBucket = `tchoply-rehearsal-bck-${suffix}`;
  const adminEmail = `admin@rehearsal-${suffix}.invalid`;
  const adminPassword = `Init!${randomBytes(10).toString('hex')}`;
  const backupPassphrase = randomBytes(24).toString('hex');

  const commonEnv = {
    NODE_ENV: 'development',
    INSTANCE_ID: `rehearsal-${suffix}`,
    LOG_LEVEL: 'warn',
    DATABASE_URL: `postgresql://${PG_SUPERUSER}:tchoply_gate_password@127.0.0.1:5432/${dbName}?schema=public`,
    REDIS_URL: 'redis://:tchoply_gate_redis@127.0.0.1:6379/3',
    S3_DRIVER: 's3',
    S3_ENDPOINT,
    S3_REGION: 'us-east-1',
    S3_BUCKET: mediaBucket,
    S3_ACCESS_KEY_ID: S3_ACCESS_KEY,
    S3_SECRET_ACCESS_KEY: S3_SECRET_KEY,
    S3_FORCE_PATH_STYLE: 'true',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    CSRF_SECRET: randomBytes(32).toString('hex'),
    ENABLE_SWAGGER_DOCS: 'false',
    BOOTSTRAP_ADMIN_EMAIL: adminEmail,
    BOOTSTRAP_ADMIN_PASSWORD: adminPassword,
    BOOTSTRAP_ADMIN_NAME: 'Admin Instance Pilote'
  };

  const children = [];

  try {
    console.log('1/6 — Préparation base PostgreSQL dédiée et buckets S3 privés...');
    psqlQuery('postgres', `CREATE DATABASE ${dbName};`);
    await ensureBucket(mediaBucket);
    await ensureBucket(backupBucket);

    console.log('2/6 — Migrations Prisma + seed socle compilé (apps/api/dist/run-seed.js)...');
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema=apps/api/prisma/schema.prisma'], {
      env: { ...process.env, ...commonEnv },
      stdio: 'pipe'
    });
    execFileSync(process.execPath, ['apps/api/dist/run-seed.js'], {
      env: { ...process.env, ...commonEnv },
      stdio: 'pipe'
    });

    console.log('3/6 — Démarrage simultané des 3 services (API :4020 + Worker :4021 + Web Standalone :3020)...');
    const apiProc = spawn(process.execPath, ['apps/api/dist/main.js'], {
      env: { ...process.env, ...commonEnv, API_PORT: '4020', API_HOST: '127.0.0.1', CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:3020' },
      stdio: 'pipe'
    });
    const workerProc = spawn(process.execPath, ['apps/worker/dist/main.js'], {
      env: { ...process.env, ...commonEnv, WORKER_HEALTH_PORT: '4021', WORKER_CONCURRENCY: '3' },
      stdio: 'pipe'
    });
    const webProc = spawn(process.execPath, ['apps/web/.next/standalone/apps/web/server.js'], {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: '3020',
        HOSTNAME: '127.0.0.1',
        API_PUBLIC_URL: 'http://127.0.0.1:4020',
        APP_PUBLIC_NAME: 'Tchoply Instance Pilote'
      },
      stdio: 'pipe'
    });
    children.push(apiProc, workerProc, webProc);

    const [apiReadyRes, workerLiveRes, webLoginRes] = await Promise.all([
      waitForHttp('http://127.0.0.1:4020/health/ready'),
      waitForHttp('http://127.0.0.1:4021/health/live'),
      waitForHttp('http://127.0.0.1:3020/login')
    ]);
    assert.equal(apiReadyRes.status, 200);
    assert.equal(workerLiveRes.status, 200);
    const loginHtml = await webLoginRes.text();
    assert.ok(loginHtml.includes('http://127.0.0.1:4020'), 'API_PUBLIC_URL non injecté dynamiquement dans Web Standalone');
    console.log('   ✔ API /health/ready=200, Worker /health/live=200, Web Standalone /login=200 (runtime URL OK)');

    console.log('4/6 — Connexion administrateur initial et paramétrage métier de l’instance...');
    const loginRes = await fetch('http://127.0.0.1:4020/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword, deviceContext: 'rehearsal-v1' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.getSetCookie?.() ?? [])[0]?.split(';')[0] ?? '';
    const loginData = await loginRes.json();
    const csrf = loginData.csrfToken;
    assert.ok(cookie && csrf);

    const patchProfile = await fetch('http://127.0.0.1:4020/api/v1/settings/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({
        displayName: 'Entreprise Démo Instance',
        currencyCode: 'EUR',
        currencyExponent: 2,
        currencySymbol: '€',
        timezone: 'UTC'
      })
    });
    assert.equal(patchProfile.status, 200);

    const boot = await (await fetch('http://127.0.0.1:4020/api/v1/settings/bootstrap')).json();
    assert.equal(boot.displayName, 'Entreprise Démo Instance');
    assert.equal(boot.currencyCode, 'EUR');
    console.log('   ✔ Paramétrage entreprise persisté et exposé par /api/v1/settings/bootstrap');

    console.log('5/6 — Contrôle sécurité médias fail-closed (401) & en-tête x-correlation-id...');
    const mediaUnauth = await fetch('http://127.0.0.1:4020/api/v1/media/00000000-0000-0000-0000-000000000000/signed-url');
    assert.equal(mediaUnauth.status, 401);
    assert.ok(mediaUnauth.headers.get('x-correlation-id'));

    console.log('6/6 — Sauvegarde chiffrée initiale AES-256-CBC/PBKDF2 vers S3...');
    const sqlDump = dockerExecPg(['pg_dump', '-U', PG_SUPERUSER, '-d', dbName, '--no-owner', '--no-privileges']);
    const gz = gzipSync(sqlDump, { level: 9 });
    const salt = randomBytes(8);
    const derived = pbkdf2Sync(backupPassphrase, salt, 200000, 48, 'sha256');
    const cipher = createCipheriv('aes-256-cbc', derived.subarray(0, 32), derived.subarray(32, 48));
    const enc = Buffer.concat([Buffer.from('Salted__', 'ascii'), salt, cipher.update(gz), cipher.final()]);
    const sha = createHash('sha256').update(enc).digest('hex');

    await s3.send(new PutObjectCommand({ Bucket: backupBucket, Key: `postgres/${dbName}.sql.gz.enc`, Body: enc }));
    await s3.send(new PutObjectCommand({ Bucket: backupBucket, Key: `postgres/${dbName}.sql.gz.enc.sha256`, Body: `${sha}  ${dbName}.sql.gz.enc\n` }));
    console.log(`   ✔ Sauvegarde initiale externalisée (${enc.length} octets, sha256=${sha.slice(0, 12)}...)`);

    console.log('\n================================================================');
    console.log('RÉPÉTITION DÉPLOIEMENT INSTANCE DÉDIÉE v1.0.0 : 6/6 ÉTAPES PASSÉES');
    console.log('================================================================');
  } finally {
    for (const c of children) {
      if (!c.killed) c.kill('SIGTERM');
    }
    await new Promise((r) => setTimeout(r, 400));
    try {
      psqlQuery('postgres', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();`);
      psqlQuery('postgres', `DROP DATABASE IF EXISTS ${dbName};`);
    } catch {
      // ignore cleanup error
    }
  }
}

main().catch((err) => {
  console.error('\nÉCHEC RÉPÉTITION INSTANCE v1.0.0 :', err);
  process.exit(1);
});
