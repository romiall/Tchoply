#!/usr/bin/env node
/**
 * Tchoply — Vérification automatisée Jalon J6 (EP-16) :
 *  1. Isolation croisée stricte entre 2 instances dédiées (Doc 08 §6.1 — Instance A vs Instance B)
 *  2. Sauvegarde PostgreSQL chiffrée AES-256-CBC/PBKDF2 externalisée S3 + restauration sur base vierge
 *     + réconciliation grand livre stock + mesure RTO (Doc 08 §6.4).
 *
 * Prérequis : pile locale Docker `infra/compose/docker-compose.gate.yml` démarrée (postgres, redis, minio)
 * et workspace `@tchoply/api` compilé (`apps/api/dist/main.js` + `apps/api/dist/run-seed.js`).
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';

const PG_CONTAINER = process.env.J6_PG_CONTAINER ?? 'tchoply-gate-v1-postgres-1';
const PG_SUPERUSER = process.env.J6_PG_SUPERUSER ?? 'tchoply';
const S3_ENDPOINT = process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9000';
const S3_ACCESS_KEY = process.env.S3_ACCESS_KEY_ID ?? 'tchoply_minio_admin';
const S3_SECRET_KEY = process.env.S3_SECRET_ACCESS_KEY ?? 'tchoply_minio_password';

// PNG minimal valide 1x1 (octets magiques authentiques)
const VALID_1X1_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex'
);

const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY }
});

/** Chiffrement compatible OpenSSL (`openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt`) */
function encryptOpenSslAes256Pbkdf2(plaintextBuf, passphrase) {
  const salt = randomBytes(8);
  const derived = pbkdf2Sync(passphrase, salt, 200000, 48, 'sha256');
  const key = derived.subarray(0, 32);
  const iv = derived.subarray(32, 48);
  const cipher = createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);
  return Buffer.concat([Buffer.from('Salted__', 'ascii'), salt, encrypted]);
}

function decryptOpenSslAes256Pbkdf2(encryptedBuf, passphrase) {
  const header = encryptedBuf.subarray(0, 8).toString('ascii');
  assert.equal(header, 'Salted__', 'En-tête OpenSSL Salted__ manquant sur archive chiffrée');
  const salt = encryptedBuf.subarray(8, 16);
  const payload = encryptedBuf.subarray(16);
  const derived = pbkdf2Sync(passphrase, salt, 200000, 48, 'sha256');
  const key = derived.subarray(0, 32);
  const iv = derived.subarray(32, 48);
  const decipher = createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([decipher.update(payload), decipher.final()]);
}

function dockerExecPg(args, inputBuf) {
  return execFileSync('docker', ['exec', '-i', PG_CONTAINER, ...args], {
    input: inputBuf,
    maxBuffer: 64 * 1024 * 1024
  });
}

function psqlQuery(db, sql, user = PG_SUPERUSER) {
  return dockerExecPg(['psql', '-v', 'ON_ERROR_STOP=1', '-U', user, '-d', db, '-tAc', sql])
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

class InstanceClient {
  constructor(baseUrl, label) {
    this.baseUrl = baseUrl;
    this.label = label;
    this.cookie = '';
    this.csrfToken = '';
  }

  async req(path, opts = {}) {
    const method = (opts.method ?? 'GET').toUpperCase();
    const headers = { ...(opts.headers ?? {}) };
    if (opts.cookieOverride !== undefined) {
      if (opts.cookieOverride) headers['Cookie'] = opts.cookieOverride;
    } else if (this.cookie) {
      headers['Cookie'] = this.cookie;
    }
    if (method !== 'GET' && method !== 'HEAD' && this.csrfToken && !opts.omitCsrf) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }
    let body = opts.body;
    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.json);
    }

    const res = await fetch(`${this.baseUrl}${path}`, { method, headers, body });
    const setCookies = res.headers.getSetCookie?.() ?? [];
    if (opts.cookieOverride === undefined) {
      for (const raw of setCookies) {
        const pair = raw.split(';')[0];
        if (pair) this.cookie = pair;
      }
    }

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (opts.expectStatus !== undefined) {
      assert.equal(
        res.status,
        opts.expectStatus,
        `[${this.label}] ${method} ${path} attendu HTTP ${opts.expectStatus}, reçu ${res.status}: ${text}`
      );
    } else if (!res.ok) {
      throw new Error(`[${this.label}] ${method} ${path} échoué HTTP ${res.status}: ${text}`);
    }

    return { status: res.status, headers: res.headers, data };
  }

  async login(email, password) {
    const res = await this.req('/api/v1/auth/login', {
      method: 'POST',
      json: { email, password, deviceContext: `j6-${this.label}` }
    });
    this.csrfToken = res.data.csrfToken;
    return res.data;
  }
}

async function waitForHealth(baseUrl, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health/ready`);
      if (res.ok) return;
    } catch {
      // en attente de démarrage
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`API ${baseUrl} indisponible après ${timeoutMs} ms`);
}

function runPrismaMigrateAndSeed(envVars) {
  const prismaCli = 'node_modules/prisma/build/index.js';
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema=apps/api/prisma/schema.prisma'], {
    env: { ...process.env, ...envVars },
    stdio: 'pipe'
  });
  // Exécute le binaire de seed compilé utilisé dans l'image OCI de production
  execFileSync(process.execPath, ['apps/api/dist/run-seed.js'], {
    env: { ...process.env, ...envVars },
    stdio: 'pipe'
  });
}

const checks = [];
async function step(id, title, fn) {
  const start = Date.now();
  await fn();
  const ms = Date.now() - start;
  checks.push({ id, title, ms });
  console.log(`✔ [${id}] ${title} (${ms} ms)`);
}

async function main() {
  const suffix = Date.now().toString().slice(-6);
  const dbA = `tchoply_j6_inst_a_${suffix}`;
  const dbB = `tchoply_j6_inst_b_${suffix}`;
  const dbRestore = `tchoply_j6_restore_${suffix}`;
  const roleA = `tchoply_role_a_${suffix}`;
  const roleB = `tchoply_role_b_${suffix}`;
  const passA = `PgPassInstA_${suffix}!`;
  const passB = `PgPassInstB_${suffix}!`;
  const bucketA = `tchoply-j6-inst-a-${suffix}`;
  const bucketB = `tchoply-j6-inst-b-${suffix}`;
  const bucketBackup = `tchoply-j6-backups-${suffix}`;

  const envA = {
    NODE_ENV: 'development',
    INSTANCE_ID: `inst-a-${suffix}`,
    LOG_LEVEL: 'warn',
    API_PORT: '4001',
    API_HOST: '127.0.0.1',
    CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:3001',
    DATABASE_URL: `postgresql://${roleA}:${passA}@127.0.0.1:5432/${dbA}?schema=public`,
    REDIS_URL: 'redis://:tchoply_gate_redis@127.0.0.1:6379/1',
    SESSION_SECRET: `inst-a-session-secret-${suffix}-0123456789abcdef`,
    CSRF_SECRET: `inst-a-csrf-secret-${suffix}-fedcba9876543210`,
    ENABLE_SWAGGER_DOCS: 'false',
    S3_DRIVER: 's3',
    S3_ENDPOINT,
    S3_REGION: 'us-east-1',
    S3_BUCKET: bucketA,
    S3_ACCESS_KEY_ID: S3_ACCESS_KEY,
    S3_SECRET_ACCESS_KEY: S3_SECRET_KEY,
    S3_FORCE_PATH_STYLE: 'true',
    META_VERIFY_TOKEN: `verify-token-a-${suffix}`,
    META_APP_SECRET: `meta-app-secret-inst-a-${suffix}`,
    BOOTSTRAP_ADMIN_EMAIL: 'admin@inst-a.invalid',
    BOOTSTRAP_ADMIN_PASSWORD: 'AdminInstAPass!2026',
    BOOTSTRAP_ADMIN_NAME: 'Admin Instance A'
  };

  const envB = {
    NODE_ENV: 'development',
    INSTANCE_ID: `inst-b-${suffix}`,
    LOG_LEVEL: 'warn',
    API_PORT: '4002',
    API_HOST: '127.0.0.1',
    CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:3002',
    DATABASE_URL: `postgresql://${roleB}:${passB}@127.0.0.1:5432/${dbB}?schema=public`,
    REDIS_URL: 'redis://:tchoply_gate_redis@127.0.0.1:6379/2',
    SESSION_SECRET: `inst-b-session-secret-${suffix}-abcdef0123456789`,
    CSRF_SECRET: `inst-b-csrf-secret-${suffix}-9876543210fedcba`,
    ENABLE_SWAGGER_DOCS: 'false',
    S3_DRIVER: 's3',
    S3_ENDPOINT,
    S3_REGION: 'us-east-1',
    S3_BUCKET: bucketB,
    S3_ACCESS_KEY_ID: S3_ACCESS_KEY,
    S3_SECRET_ACCESS_KEY: S3_SECRET_KEY,
    S3_FORCE_PATH_STYLE: 'true',
    META_VERIFY_TOKEN: `verify-token-b-${suffix}`,
    META_APP_SECRET: `meta-app-secret-inst-b-${suffix}`,
    BOOTSTRAP_ADMIN_EMAIL: 'admin@inst-b.invalid',
    BOOTSTRAP_ADMIN_PASSWORD: 'AdminInstBPass!2026',
    BOOTSTRAP_ADMIN_NAME: 'Admin Instance B'
  };

  const children = [];
  const sentinelSku = `SKU-ISO-A-${suffix}`;
  const backupPassphrase = `TchoplyBackupKey!${suffix}!2026`;
  let backupKey = '';
  let expectedSha256 = '';
  let mediaAId = '';

  try {
    await step('PROVISION-2-INSTANCES', 'Provisionnement DB/rôles/buckets séparés + migrations Prisma + seed OCI compilé sur Instance A et Instance B', async () => {
      psqlQuery('postgres', `CREATE ROLE ${roleA} LOGIN PASSWORD '${passA}';`);
      psqlQuery('postgres', `CREATE ROLE ${roleB} LOGIN PASSWORD '${passB}';`);
      psqlQuery('postgres', `CREATE DATABASE ${dbA} OWNER ${roleA};`);
      psqlQuery('postgres', `CREATE DATABASE ${dbB} OWNER ${roleB};`);
      // Isolation SQL stricte : révoquer PUBLIC CONNECT sur chaque base dédiée
      psqlQuery('postgres', `REVOKE CONNECT ON DATABASE ${dbA} FROM PUBLIC; GRANT CONNECT ON DATABASE ${dbA} TO ${roleA};`);
      psqlQuery('postgres', `REVOKE CONNECT ON DATABASE ${dbB} FROM PUBLIC; GRANT CONNECT ON DATABASE ${dbB} TO ${roleB};`);

      await ensureBucket(bucketA);
      await ensureBucket(bucketB);
      await ensureBucket(bucketBackup);

      runPrismaMigrateAndSeed(envA);
      runPrismaMigrateAndSeed(envB);

      const procA = spawn(process.execPath, ['apps/api/dist/main.js'], {
        env: { ...process.env, ...envA },
        stdio: 'pipe'
      });
      const procB = spawn(process.execPath, ['apps/api/dist/main.js'], {
        env: { ...process.env, ...envB },
        stdio: 'pipe'
      });
      children.push(procA, procB);

      await Promise.all([waitForHealth('http://127.0.0.1:4001'), waitForHealth('http://127.0.0.1:4002')]);
    });

    const clientA = new InstanceClient('http://127.0.0.1:4001', 'Instance-A');
    const clientB = new InstanceClient('http://127.0.0.1:4002', 'Instance-B');

    await step('ISO-1-SMOKE', 'Smoke tests (/health/live, /health/ready, x-correlation-id, fail-closed médias 401) sur A et B', async () => {
      for (const client of [clientA, clientB]) {
        const live = await client.req('/health/live', { expectStatus: 200 });
        assert.ok(live.headers.get('x-correlation-id'), 'x-correlation-id manquant');
        const ready = await client.req('/health/ready', { expectStatus: 200 });
        assert.equal(ready.data.status, 'ready');
        await client.req('/api/v1/media/00000000-0000-0000-0000-000000000000/signed-url', {
          expectStatus: 401
        });
      }
    });

    await step('ISO-2-SESSIONS', 'Isolation sessions : cookie de session valide d’Instance A rejeté 401 sur Instance B', async () => {
      await clientA.login(envA.BOOTSTRAP_ADMIN_EMAIL, envA.BOOTSTRAP_ADMIN_PASSWORD);
      await clientB.login(envB.BOOTSTRAP_ADMIN_EMAIL, envB.BOOTSTRAP_ADMIN_PASSWORD);

      const meA = await clientA.req('/api/v1/auth/me', { expectStatus: 200 });
      assert.equal(meA.data.email, envA.BOOTSTRAP_ADMIN_EMAIL);

      // Rejeu du cookie d'Instance A sur Instance B -> 401 obligatoire
      await clientB.req('/api/v1/auth/me', {
        cookieOverride: clientA.cookie,
        expectStatus: 401
      });
    });

    await step('ISO-3-DATA-AND-DB', 'Isolation données métier & PostgreSQL : écritures sur A invisibles sur B et connexion croisée PG refusée', async () => {
      await clientA.req('/api/v1/contacts', {
        method: 'POST',
        json: { fullName: 'Client Sentinelle A', identityType: 'phone', identityValue: '+000700001111' }
      });

      const prodA = await clientA.req('/api/v1/catalog/products', {
        method: 'POST',
        json: { reference: sentinelSku, name: 'Produit Sentinelle Instance A', defaultSku: sentinelSku }
      });
      const variantAId = prodA.data.variants[0].id;
      const locsA = await clientA.req('/api/v1/stocks/locations');
      await clientA.req('/api/v1/stocks/entries', {
        method: 'POST',
        json: { variantId: variantAId, locationId: locsA.data[0].id, quantity: 15, reason: 'Stock sentinelle J6' }
      });

      const contactsB = await clientB.req('/api/v1/contacts');
      assert.equal(contactsB.data.items.length, 0, 'Fuite de contacts A vers B');
      const productsB = await clientB.req('/api/v1/catalog/products');
      assert.equal(productsB.data.items.length, 0, 'Fuite de produits A vers B');

      // Vérifier qu'au niveau PostgreSQL roleA ne peut pas se connecter à dbB
      let crossPgBlocked = false;
      try {
        psqlQuery(dbB, 'SELECT 1;', roleA);
      } catch {
        crossPgBlocked = true;
      }
      assert.equal(crossPgBlocked, true, 'roleA a pu se connecter à dbB !');
    });

    await step('ISO-4-S3-MEDIA', 'Isolation stockage objet S3 privé : média uploadé sur A inaccessible sur B (404)', async () => {
      const form = new FormData();
      form.append('category', 'product');
      form.append('file', new Blob([VALID_1X1_PNG], { type: 'image/png' }), 'sentinelle-a.png');
      const uploadedA = await clientA.req('/api/v1/media/upload', { method: 'POST', body: form });
      mediaAId = uploadedA.data.id;

      const signedA = await clientA.req(`/api/v1/media/${mediaAId}/signed-url`, { expectStatus: 200 });
      assert.ok(signedA.data.url.includes(bucketA), 'URL signée A ne pointe pas vers bucketA');

      await clientB.req(`/api/v1/media/${mediaAId}/signed-url`, { expectStatus: 404 });
    });

    await step('ISO-5-WEBHOOK-HMAC', 'Isolation webhooks Meta : payload signé pour Instance A accepté sur A et rejeté 401 sur Instance B', async () => {
      const phoneNumberId = `pn-inst-a-${suffix}`;
      await clientA.req('/api/v1/whatsapp/integrations', {
        method: 'PUT',
        json: {
          accountExternalId: 'waba-inst-a',
          phoneNumberId,
          displayPhone: '+000700000001',
          secretRef: 'META_ACCESS_TOKEN'
        }
      });

      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: phoneNumberId },
                  contacts: [{ wa_id: '000700009999', profile: { name: 'Prospect Webhook A' } }],
                  messages: [
                    {
                      id: `wamid.iso.${suffix}`,
                      from: '+000700009999',
                      type: 'text',
                      text: { body: 'Test isolation webhook' }
                    }
                  ]
                }
              }
            ]
          }
        ]
      };
      const raw = JSON.stringify(payload);
      const sigA = `sha256=${createHmac('sha256', envA.META_APP_SECRET).update(raw).digest('hex')}`;

      // Accepté sur Instance A
      const okA = await clientA.req('/webhooks/meta/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sigA },
        body: raw,
        expectStatus: 200
      });
      assert.equal(okA.data.accepted, 1);

      // Rejeté 401 sur Instance B (secret différent)
      await clientB.req('/webhooks/meta/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sigA },
        body: raw,
        expectStatus: 401
      });
    });

    await step('ISO-6-SSE-ISOLATION', 'Isolation temps réel SSE (ADR-0010) : événements émis sur A jamais reçus sur le flux SSE de B', async () => {
      const controller = new AbortController();
      const receivedOnB = [];

      const sseRes = await fetch('http://127.0.0.1:4002/api/v1/events/stream', {
        headers: { Cookie: clientB.cookie },
        signal: controller.signal
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body.getReader();

      const pump = (async () => {
        const decoder = new TextDecoder();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            if (chunk.includes('data:')) receivedOnB.push(chunk);
          }
        } catch {
          // fermeture normale via AbortController
        }
      })();

      // Émettre un événement métier temps réel sur Instance A
      const payload2 = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: `pn-inst-a-${suffix}` },
                  contacts: [{ wa_id: '000700008888', profile: { name: 'Prospect SSE A' } }],
                  messages: [
                    {
                      id: `wamid.sse.${suffix}`,
                      from: '+000700008888',
                      type: 'text',
                      text: { body: 'Événement SSE destiné à A uniquement' }
                    }
                  ]
                }
              }
            ]
          }
        ]
      };
      const raw2 = JSON.stringify(payload2);
      const sig2 = `sha256=${createHmac('sha256', envA.META_APP_SECRET).update(raw2).digest('hex')}`;
      await clientA.req('/webhooks/meta/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig2 },
        body: raw2,
        expectStatus: 200
      });

      await new Promise((r) => setTimeout(r, 1200));
      controller.abort();
      await pump;

      const businessEventsOnB = receivedOnB.filter((chunk) => chunk.includes('conversation.message_received'));
      assert.equal(businessEventsOnB.length, 0, 'Fuite d’événements SSE d’Instance A vers Instance B !');
    });

    await step('BCK-1-ENCRYPTED-EXPORT', 'Sauvegarde pg_dump gzip + chiffrement AES-256-CBC/PBKDF2 + SHA-256 + externalisation S3', async () => {
      const sqlDump = dockerExecPg(['pg_dump', '-U', PG_SUPERUSER, '-d', dbA, '--no-owner', '--no-privileges']);
      assert.ok(sqlDump.length > 10000, 'Dump SQL anormalement court');

      const gzBuf = gzipSync(sqlDump, { level: 9 });
      const encBuf = encryptOpenSslAes256Pbkdf2(gzBuf, backupPassphrase);

      // Prouver que l'archive chiffrée ne contient PAS les données sentinelles en clair
      assert.equal(encBuf.includes(Buffer.from(sentinelSku, 'utf8')), false, 'Archive de sauvegarde non chiffrée !');

      expectedSha256 = createHash('sha256').update(encBuf).digest('hex');
      backupKey = `postgres/${envA.INSTANCE_ID}_${suffix}.sql.gz.enc`;

      await s3.send(
        new PutObjectCommand({
          Bucket: bucketBackup,
          Key: backupKey,
          Body: encBuf,
          ContentType: 'application/octet-stream'
        })
      );
      await s3.send(
        new PutObjectCommand({
          Bucket: bucketBackup,
          Key: `${backupKey}.sha256`,
          Body: `${expectedSha256}  ${backupKey}\n`,
          ContentType: 'text/plain'
        })
      );
    });

    await step('BCK-2-RESTORE-VERIFY-RTO', 'Téléchargement S3, contrôle SHA-256, déchiffrement, restauration sur base vierge, réconciliation stock et mesure RTO', async () => {
      const rtoStart = Date.now();

      const obj = await s3.send(new GetObjectCommand({ Bucket: bucketBackup, Key: backupKey }));
      const downloadedEnc = Buffer.from(await obj.Body.transformToByteArray());
      const shaObj = await s3.send(new GetObjectCommand({ Bucket: bucketBackup, Key: `${backupKey}.sha256` }));
      const shaText = (await shaObj.Body.transformToString()).trim();
      const actualSha = createHash('sha256').update(downloadedEnc).digest('hex');

      assert.equal(actualSha, expectedSha256, 'Empreinte SHA-256 invalide après téléchargement S3');
      assert.ok(shaText.startsWith(actualSha), 'Fichier .sha256 incohérent');

      const decryptedGz = decryptOpenSslAes256Pbkdf2(downloadedEnc, backupPassphrase);
      const restoredSql = gunzipSync(decryptedGz);

      psqlQuery('postgres', `CREATE DATABASE ${dbRestore};`);
      dockerExecPg(['psql', '-v', 'ON_ERROR_STOP=1', '-U', PG_SUPERUSER, '-d', dbRestore], restoredSql);

      const tableCount = Number(
        psqlQuery(
          dbRestore,
          "SELECT count(*) FROM information_schema.tables WHERE table_schema='public';"
        )
      );
      assert.equal(tableCount, 106, `Attendu 106 tables restaurées, trouvé ${tableCount}`);

      const sentinelCount = Number(
        psqlQuery(dbRestore, `SELECT count(*) FROM product WHERE reference = '${sentinelSku}';`)
      );
      assert.equal(sentinelCount, 1, 'Produit sentinelle absent après restauration');

      const restoredQty = Number(
        psqlQuery(
          dbRestore,
          `SELECT COALESCE(SUM(physical_qty), 0) FROM stock_balance;`
        )
      );
      assert.equal(restoredQty, 15, `Quantité stock restaurée attendue 15, trouvée ${restoredQty}`);

      // Réconciliation mathématique complète : SUM(stock_movement) == stock_balance (ADR-0009 / Doc 08 §6.4)
      const stockDrift = Number(
        psqlQuery(
          dbRestore,
          `SELECT count(*) FROM (
            SELECT COALESCE(b.variant_id, m.variant_id) AS variant_id, COALESCE(b.location_id, m.location_id) AS location_id
            FROM stock_balance b
            FULL OUTER JOIN (
              SELECT variant_id, location_id, SUM(delta_physical) AS sum_phys, SUM(delta_reserved) AS sum_res
              FROM stock_movement
              GROUP BY variant_id, location_id
            ) m ON b.variant_id = m.variant_id AND b.location_id = m.location_id
            WHERE COALESCE(b.physical_qty, 0) <> COALESCE(m.sum_phys, 0)
               OR COALESCE(b.reserved_qty, 0) <> COALESCE(m.sum_res, 0)
          ) drift;`
        )
      );
      assert.equal(stockDrift, 0, `Dérive du grand livre stock détectée : ${stockDrift}`);

      const rtoSec = ((Date.now() - rtoStart) / 1000).toFixed(2);
      console.log(`   ↳ RTO mesuré : ${rtoSec} s | tables=${tableCount} | stock_drift=0 | sentinelle=${sentinelSku}`);
    });

    console.log('\n================================================================');
    console.log(`JALON J6 — ISOLATION & BACKUP/RESTORE : ${checks.length}/${checks.length} CONTRÔLES PASSÉS`);
    console.log('================================================================');
  } finally {
    for (const child of children) {
      if (!child.killed) {
        child.kill('SIGTERM');
      }
    }
    await new Promise((r) => setTimeout(r, 400));
    for (const db of [dbA, dbB, dbRestore]) {
      try {
        psqlQuery(
          'postgres',
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${db}' AND pid <> pg_backend_pid();`
        );
        psqlQuery('postgres', `DROP DATABASE IF EXISTS ${db};`);
      } catch {
        // ignore cleanup error
      }
    }
    for (const role of [roleA, roleB]) {
      try {
        psqlQuery('postgres', `DROP ROLE IF EXISTS ${role};`);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

main().catch((err) => {
  console.error('\nÉCHEC VÉRIFICATION JALON J6 :', err);
  process.exit(1);
});
