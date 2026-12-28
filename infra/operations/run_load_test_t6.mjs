#!/usr/bin/env node
/**
 * Tchoply — Suite de tests de performance et charge T6 (Doc 08 §5.1 — DEC-013, NFR-PERF-001..003).
 * Exécute 4 campagnes de charge réelles contre API + PostgreSQL 16 + Redis 7 + MinIO S3 :
 *   1. 30 utilisateurs concurrents CRUD (contacts, catalogue, commandes, discussions, dashboard) -> p95 <= 2000 ms, erreurs < 0,5 %
 *   2. 20 confirmations de commandes concurrentes sur stock limité (= 5 unités) -> exactement 5 succès, 0 sur-réservation, drift = 0
 *   3. Rafale de 100 webhooks Meta HMAC (dont 15 doublons) -> p95 < 500 ms, 85 acceptés, 15 dédupliqués
 *   4. 30 flux SSE simultanés (/api/v1/events/stream) + diffusion temps réel + rattrapage REST
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';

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
  return execFileSync('docker', ['exec', '-i', PG_CONTAINER, ...args], { maxBuffer: 64 * 1024 * 1024 });
}

function psqlQuery(db, sql) {
  return dockerExecPg(['psql', '-v', 'ON_ERROR_STOP=1', '-U', PG_SUPERUSER, '-d', db, '-tAc', sql])
    .toString('utf8')
    .trim();
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function waitForReady(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // en attente
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timeout readiness ${url}`);
}

async function main() {
  const suffix = Date.now().toString().slice(-6);
  const dbName = `tchoply_load_t6_${suffix}`;
  const bucket = `tchoply-t6-${suffix}`;
  const metaSecret = `t6-meta-secret-${suffix}`;
  const adminEmail = `admin@t6-${suffix}.invalid`;
  const adminPassword = `LoadT6Pass!${suffix}`;
  const baseUrl = 'http://127.0.0.1:4030';

  const envVars = {
    NODE_ENV: 'development',
    INSTANCE_ID: `load-t6-${suffix}`,
    LOG_LEVEL: 'error',
    API_PORT: '4030',
    API_HOST: '127.0.0.1',
    CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:3030',
    DATABASE_URL: `postgresql://${PG_SUPERUSER}:tchoply_gate_password@127.0.0.1:5432/${dbName}?schema=public`,
    REDIS_URL: 'redis://:tchoply_gate_redis@127.0.0.1:6379/4',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    CSRF_SECRET: randomBytes(32).toString('hex'),
    ENABLE_SWAGGER_DOCS: 'false',
    S3_DRIVER: 's3',
    S3_ENDPOINT,
    S3_REGION: 'us-east-1',
    S3_BUCKET: bucket,
    S3_ACCESS_KEY_ID: S3_ACCESS_KEY,
    S3_SECRET_ACCESS_KEY: S3_SECRET_KEY,
    S3_FORCE_PATH_STYLE: 'true',
    META_APP_SECRET: metaSecret,
    META_VERIFY_TOKEN: `verify-${suffix}`,
    BOOTSTRAP_ADMIN_EMAIL: adminEmail,
    BOOTSTRAP_ADMIN_PASSWORD: adminPassword,
    BOOTSTRAP_ADMIN_NAME: 'Admin Charge T6'
  };

  let apiProc = null;

  try {
    psqlQuery('postgres', `CREATE DATABASE ${dbName};`);
    try {
      await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    }

    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema=apps/api/prisma/schema.prisma'], {
      env: { ...process.env, ...envVars },
      stdio: 'pipe'
    });
    execFileSync(process.execPath, ['apps/api/dist/run-seed.js'], {
      env: { ...process.env, ...envVars },
      stdio: 'pipe'
    });

    apiProc = spawn(process.execPath, ['apps/api/dist/main.js'], {
      env: { ...process.env, ...envVars },
      stdio: 'pipe'
    });
    await waitForReady(`${baseUrl}/health/ready`);

    // Connexion admin + amorçage jeu de données
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword, deviceContext: 'load-t6' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.getSetCookie?.() ?? [])[0]?.split(';')[0] ?? '';
    const { csrfToken } = await loginRes.json();

    const apiReq = async (path, opts = {}) => {
      const method = opts.method ?? 'GET';
      const headers = { Cookie: cookie, ...(opts.headers ?? {}) };
      if (method !== 'GET' && method !== 'HEAD') headers['X-CSRF-Token'] = csrfToken;
      let body = opts.body;
      if (opts.json !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(opts.json);
      }
      const t0 = performance.now();
      const res = await fetch(`${baseUrl}${path}`, { method, headers, body });
      const text = await res.text();
      const ms = performance.now() - t0;
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { status: res.status, data, ms };
    };

    // Amorce catalogue, zone, stock limité (= 5 unités), contact et intégration WhatsApp
    const zone = (await apiReq('/api/v1/settings/delivery-zones', {
      method: 'PUT',
      json: { code: 'Z_T6', name: 'Zone Charge', defaultFeeMinor: 200, currencyCode: 'EUR' }
    })).data;
    const prod = (await apiReq('/api/v1/catalog/products', {
      method: 'POST',
      json: { reference: `SKU-T6-${suffix}`, name: 'Produit Test Charge T6', defaultSku: `SKU-T6-${suffix}` }
    })).data;
    const variantId = prod.variants[0].id;
    await apiReq(`/api/v1/catalog/variants/${variantId}/prices`, {
      method: 'POST',
      json: { priceType: 'sale', amountMinor: 2500, currencyCode: 'EUR', currencyExponent: 2 }
    });
    const locs = (await apiReq('/api/v1/stocks/locations')).data;
    const locationId = locs[0].id;
    await apiReq('/api/v1/stocks/entries', {
      method: 'POST',
      json: { variantId, locationId, quantity: 5, reason: 'Stock limité concurrence T6' }
    });
    const contact = (await apiReq('/api/v1/contacts', {
      method: 'POST',
      json: { fullName: 'Client Charge T6', identityType: 'phone', identityValue: '+000800000001' }
    })).data;
    const phoneNumberId = `pn-t6-${suffix}`;
    await apiReq('/api/v1/whatsapp/integrations', {
      method: 'PUT',
      json: {
        accountExternalId: 'waba-t6',
        phoneNumberId,
        displayPhone: '+000800000000',
        secretRef: 'META_ACCESS_TOKEN'
      }
    });

    // =========================================================================
    // BENCHMARK 1 : 30 utilisateurs concurrents CRUD (300 requêtes, p95 <= 2000 ms)
    // =========================================================================
    const endpoints = [
      '/api/v1/contacts',
      '/api/v1/catalog/products',
      '/api/v1/orders',
      '/api/v1/conversations',
      '/api/v1/reports/dashboard'
    ];
    const crudLatencies = [];
    let crudErrors = 0;

    await Promise.all(
      Array.from({ length: 30 }, async (_, userIdx) => {
        for (let iter = 0; iter < 10; iter += 1) {
          const ep = endpoints[(userIdx + iter) % endpoints.length];
          const res = await apiReq(ep);
          crudLatencies.push(res.ms);
          if (res.status >= 400) crudErrors += 1;
        }
      })
    );
    crudLatencies.sort((a, b) => a - b);
    const crudP50 = percentile(crudLatencies, 50);
    const crudP95 = percentile(crudLatencies, 95);
    const crudP99 = percentile(crudLatencies, 99);
    const crudErrorRatePct = (crudErrors / crudLatencies.length) * 100;

    assert.ok(crudP95 <= 2000, `CRUD p95=${crudP95.toFixed(1)} ms dépasse la cible DEC-013 (2000 ms)`);
    assert.ok(crudErrorRatePct < 0.5, `Taux d’erreur CRUD=${crudErrorRatePct.toFixed(2)} % (>= 0,5 %)`);
    console.log(
      `✔ [T6-1-CRUD] 30 utilisateurs / 300 requêtes : p50=${crudP50.toFixed(1)} ms | p95=${crudP95.toFixed(1)} ms (<= 2000 ms) | p99=${crudP99.toFixed(1)} ms | erreurs=${crudErrorRatePct.toFixed(2)} %`
    );

    // =========================================================================
    // BENCHMARK 2 : 20 confirmations concurrentes sur stock = 5 (0 sur-réservation)
    // =========================================================================
    const draftIds = [];
    for (let i = 0; i < 20; i += 1) {
      const d = (await apiReq('/api/v1/orders', {
        method: 'POST',
        json: {
          contactId: contact.id,
          deliveryZoneId: zone.id,
          deliveryAddress: `Rue Concurrence ${i}`,
          lines: [{ variantId, locationId, quantity: 1 }]
        }
      })).data;
      await apiReq(`/api/v1/orders/${d.id}/present-summary`, { method: 'POST' });
      draftIds.push(d.id);
    }

    const confirmOutcomes = await Promise.all(
      draftIds.map((orderId) =>
        apiReq(`/api/v1/orders/${orderId}/confirm`, {
          method: 'POST',
          json: { expectedSummaryRevision: 1, idempotencyKey: `t6-confirm-${orderId}` }
        })
      )
    );
    const confirmSuccess = confirmOutcomes.filter((r) => r.status === 200 || r.status === 201).length;
    const confirmRejected = confirmOutcomes.filter((r) => r.status === 409 || r.status === 422).length;
    const confirm5xx = confirmOutcomes.filter((r) => r.status >= 500).length;

    assert.equal(confirmSuccess, 5, `Attendu exactement 5 confirmations sur stock=5, obtenu ${confirmSuccess}`);
    assert.equal(confirmRejected, 15, `Attendu 15 refus stock métier, obtenu ${confirmRejected}`);
    assert.equal(confirm5xx, 0, `Erreurs 5xx détectées sous concurrence : ${confirm5xx}`);

    const reconcile = (await apiReq('/api/v1/stocks/reconcile')).data;
    assert.equal(reconcile.isConsistent, true);
    assert.equal(reconcile.drifts.length, 0);
    console.log(
      `✔ [T6-2-STOCK-CONCURRENCY] 20 confirmations simultanées / stock=5 : ${confirmSuccess} confirmées, ${confirmRejected} refus métier, 0 erreur 5xx, stock_drift=0`
    );

    // =========================================================================
    // BENCHMARK 3 : Rafale 100 webhooks Meta HMAC (85 uniques + 15 doublons)
    // =========================================================================
    const webhookPayloads = [];
    for (let i = 0; i < 85; i += 1) {
      webhookPayloads.push({
        id: `wamid.t6.${suffix}.${i}`,
        from: `+00081000${String(1000 + i)}`,
        name: `Prospect Rafale ${i}`
      });
    }
    // Ajouter 15 doublons exacts
    for (let i = 0; i < 15; i += 1) {
      webhookPayloads.push(webhookPayloads[i]);
    }

    const whLatencies = [];
    let whAccepted = 0;
    let whDeduplicated = 0;
    let whFailed = 0;

    // Exécuter par vagues de 5 en parallèle (~600 webhooks/min, soit 6x la cible Doc 08 §5.1 de 100/min)
    for (let offset = 0; offset < webhookPayloads.length; offset += 5) {
      const batch = webhookPayloads.slice(offset, offset + 5);
      await Promise.all(
        batch.map(async (item) => {
          const body = JSON.stringify({
            object: 'whatsapp_business_account',
            entry: [
              {
                changes: [
                  {
                    value: {
                      metadata: { phone_number_id: phoneNumberId },
                      contacts: [{ wa_id: item.from.replace(/^\+/, ''), profile: { name: item.name } }],
                      messages: [
                        {
                          id: item.id,
                          from: item.from,
                          type: 'text',
                          text: { body: `Message rafale ${item.id}` }
                        }
                      ]
                    }
                  }
                ]
              }
            ]
          });
          const sig = `sha256=${createHmac('sha256', metaSecret).update(body).digest('hex')}`;
          const t0 = performance.now();
          const res = await fetch(`${baseUrl}/webhooks/meta/whatsapp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
            body
          });
          const ms = performance.now() - t0;
          whLatencies.push(ms);
          if (res.status !== 200) {
            whFailed += 1;
            return;
          }
          const data = await res.json();
          whAccepted += data.accepted ?? 0;
          whDeduplicated += data.deduplicated ?? 0;
        })
      );
    }

    whLatencies.sort((a, b) => a - b);
    const whP95 = percentile(whLatencies, 95);
    assert.equal(whFailed, 0, `Échecs webhook sous rafale : ${whFailed}`);
    assert.equal(whAccepted, 85, `Attendu 85 messages acceptés, obtenu ${whAccepted}`);
    assert.equal(whDeduplicated, 15, `Attendu 15 doublons dédupliqués, obtenu ${whDeduplicated}`);
    assert.ok(whP95 < 500, `Webhook p95=${whP95.toFixed(1)} ms >= 500 ms`);
    console.log(
      `✔ [T6-3-WEBHOOK-BURST] 100 webhooks HMAC (15 % doublons) : p95=${whP95.toFixed(1)} ms (< 500 ms) | accepted=${whAccepted} | deduplicated=${whDeduplicated} | échecs=0`
    );

    // =========================================================================
    // BENCHMARK 4 : 30 clients SSE simultanés + diffusion temps réel + catch-up REST
    // =========================================================================
    const controllers = [];
    let connectedSse = 0;
    let receivedEvents = 0;

    const ssePromises = Array.from({ length: 30 }, async () => {
      const ctrl = new AbortController();
      controllers.push(ctrl);
      const res = await fetch(`${baseUrl}/api/v1/events/stream`, {
        headers: { Cookie: cookie },
        signal: ctrl.signal
      });
      if (res.status === 200) connectedSse += 1;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const txt = decoder.decode(value, { stream: true });
          if (txt.includes('conversation.message_received')) {
            receivedEvents += 1;
          }
        }
      } catch {
        // fermeture attendue
      }
    });

    await new Promise((r) => setTimeout(r, 600));
    // Émettre un nouvel événement webhook qui doit se diffuser aux 30 flux SSE simultanés
    const liveWhBody = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: phoneNumberId },
                contacts: [{ wa_id: '000899999999', profile: { name: 'Client SSE T6' } }],
                messages: [
                  { id: `wamid.t6.sse.${suffix}`, from: '+000899999999', type: 'text', text: { body: 'Ping SSE 30 clients' } }
                ]
              }
            }
          ]
        }
      ]
    });
    const liveSig = `sha256=${createHmac('sha256', metaSecret).update(liveWhBody).digest('hex')}`;
    const sseWh = await fetch(`${baseUrl}/webhooks/meta/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': liveSig },
      body: liveWhBody
    });
    assert.equal(sseWh.status, 200);

    await new Promise((r) => setTimeout(r, 800));
    for (const c of controllers) c.abort();
    await Promise.allSettled(ssePromises);

    const catchUp = (await apiReq('/api/v1/events/catch-up')).data;
    assert.equal(connectedSse, 30, `Attendu 30 clients SSE connectés, obtenu ${connectedSse}`);
    assert.equal(receivedEvents, 30, `Attendu 30 réceptions SSE temps réel, obtenu ${receivedEvents}`);
    assert.ok(catchUp.events.length > 0, 'Rattrapage REST catch-up vide');
    console.log(
      `✔ [T6-4-SSE-SCALE] 30 flux SSE simultanés : ${connectedSse}/30 connectés | ${receivedEvents}/30 événements reçus en direct | catch-up REST=${catchUp.events.length} événements`
    );

    console.log('\n====================================================================');
    console.log('SUITE DE PERFORMANCE & CHARGE T6 (DOC 08 §5.1) : 4/4 BENCHMARKS PASSÉS');
    console.log('====================================================================');
  } finally {
    if (apiProc && !apiProc.killed) apiProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
    try {
      psqlQuery('postgres', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();`);
      psqlQuery('postgres', `DROP DATABASE IF EXISTS ${dbName};`);
    } catch {
      // ignore cleanup
    }
  }
}

main().catch((err) => {
  console.error('\nÉCHEC SUITE DE CHARGE T6 :', err);
  process.exit(1);
});
