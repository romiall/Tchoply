#!/usr/bin/env node
/**
 * Tchoply — Orchestrateur autonome de la suite E2E Playwright T4 (Doc 08 §2.5 & §5.2).
 * Provisionne une base isolée + API (:4040) + Web Standalone (:3040), prépare une mission
 * assignée au livreur en statut `in_transit`, exécute Playwright (Desktop + RBAC 403 + PWA Offline),
 * puis nettoie proprement.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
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

function psqlQuery(db, sql) {
  return execFileSync(
    'docker',
    ['exec', '-i', PG_CONTAINER, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', PG_SUPERUSER, '-d', db, '-tAc', sql],
    { maxBuffer: 16 * 1024 * 1024 }
  )
    .toString('utf8')
    .trim();
}

async function waitForHttp(url, timeoutMs = 35000) {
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
  throw new Error(`Endpoint ${url} indisponible après ${timeoutMs} ms`);
}

async function main() {
  const suffix = Date.now().toString().slice(-6);
  const dbName = `tchoply_e2e_t4_${suffix}`;
  const bucket = `tchoply-t4-${suffix}`;
  const adminEmail = `admin@t4-${suffix}.invalid`;
  const adminPassword = `AdminT4Pass!${suffix}`;
  const courierEmail = `courier@t4-${suffix}.invalid`;
  const courierPassword = `CourierT4Pass!${suffix}`;
  const apiUrl = 'http://127.0.0.1:4040';
  const webUrl = 'http://127.0.0.1:3040';

  const envVars = {
    NODE_ENV: 'development',
    INSTANCE_ID: `e2e-t4-${suffix}`,
    LOG_LEVEL: 'warn',
    API_PORT: '4040',
    API_HOST: '127.0.0.1',
    CORS_ALLOWED_ORIGINS: webUrl,
    DATABASE_URL: `postgresql://${PG_SUPERUSER}:tchoply_gate_password@127.0.0.1:5432/${dbName}?schema=public`,
    REDIS_URL: 'redis://:tchoply_gate_redis@127.0.0.1:6379/5',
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
    BOOTSTRAP_ADMIN_EMAIL: adminEmail,
    BOOTSTRAP_ADMIN_PASSWORD: adminPassword,
    BOOTSTRAP_ADMIN_NAME: 'Admin E2E T4'
  };

  const children = [];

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

    const apiProc = spawn(process.execPath, ['apps/api/dist/main.js'], {
      env: { ...process.env, ...envVars },
      stdio: 'pipe'
    });
    const webProc = spawn(
      process.execPath,
      ['../../node_modules/next/dist/bin/next', 'start', '-p', '3040', '-H', '127.0.0.1'],
      {
        cwd: 'apps/web',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          API_PUBLIC_URL: apiUrl,
          APP_PUBLIC_NAME: 'Tchoply E2E T4'
        },
        stdio: 'pipe'
      }
    );
    children.push(apiProc, webProc);

    await Promise.all([waitForHttp(`${apiUrl}/health/ready`), waitForHttp(`${webUrl}/login`)]);

    // Amorcer livreur, produit, stock=10, commande confirmée & mission in_transit
    const loginRes = await fetch(`${apiUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword, deviceContext: 't4-seed' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.getSetCookie?.() ?? [])[0]?.split(';')[0] ?? '';
    const { csrfToken } = await loginRes.json();

    const apiReq = async (path, method = 'GET', json) => {
      const headers = { Cookie: cookie };
      if (method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
      if (json !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${apiUrl}${path}`, {
        method,
        headers,
        body: json !== undefined ? JSON.stringify(json) : undefined
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
      return text ? JSON.parse(text) : null;
    };

    const courier = await apiReq('/api/v1/admin/users', 'POST', {
      email: courierEmail,
      fullName: 'Livreur E2E T4',
      password: courierPassword,
      roleCodes: ['courier']
    });
    const zone = await apiReq('/api/v1/settings/delivery-zones', 'PUT', {
      code: 'ZONE_T4',
      name: 'Zone T4',
      defaultFeeMinor: 0,
      currencyCode: 'EUR'
    });
    const prod = await apiReq('/api/v1/catalog/products', 'POST', {
      reference: `SKU-T4-${suffix}`,
      name: 'Colis Test PWA',
      defaultSku: `SKU-T4-${suffix}`
    });
    const variantId = prod.variants[0].id;
    await apiReq(`/api/v1/catalog/variants/${variantId}/prices`, 'POST', {
      priceType: 'sale',
      amountMinor: 5000,
      currencyCode: 'EUR',
      currencyExponent: 2
    });
    const locs = await apiReq('/api/v1/stocks/locations');
    const locId = locs[0].id;
    await apiReq('/api/v1/stocks/entries', 'POST', {
      variantId,
      locationId: locId,
      quantity: 10,
      reason: 'Stock initial E2E T4'
    });
    const contact = await apiReq('/api/v1/contacts', 'POST', {
      fullName: 'Destinataire PWA T4',
      identityType: 'phone',
      identityValue: '+000900001234'
    });
    const order = await apiReq('/api/v1/orders', 'POST', {
      contactId: contact.id,
      deliveryZoneId: zone.id,
      deliveryAddress: '42 Avenue Terrain',
      lines: [{ variantId, locationId: locId, quantity: 1 }]
    });
    await apiReq(`/api/v1/orders/${order.id}/present-summary`, 'POST', {});
    await apiReq(`/api/v1/orders/${order.id}/confirm`, 'POST', {
      expectedSummaryRevision: 1,
      idempotencyKey: `t4-confirm-${order.id}`
    });
    await apiReq(`/api/v1/orders/${order.id}/prepare`, 'POST', {});
    await apiReq(`/api/v1/orders/${order.id}/ready`, 'POST', {});

    const mission = await apiReq('/api/v1/deliveries/missions', 'POST', {
      orderId: order.id,
      courierUserId: courier.id,
      requiredProofTypes: ['recipient_code']
    });

    // Passer la mission à in_transit pour que le livreur puisse livrer hors-ligne
    const cLogin = await fetch(`${apiUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: courierEmail, password: courierPassword, deviceContext: 't4-courier-init' })
    });
    const cCookie = (cLogin.headers.getSetCookie?.() ?? [])[0]?.split(';')[0] ?? '';
    const { csrfToken: cCsrf } = await cLogin.json();
    const transitRes = await fetch(`${apiUrl}/api/v1/deliveries/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cCookie, 'X-CSRF-Token': cCsrf },
      body: JSON.stringify({
        operations: [
          {
            missionId: mission.id,
            clientOperationUuid: '11111111-1111-4111-8111-111111111111',
            expectedVersion: 1,
            toStatus: 'in_transit'
          }
        ]
      })
    });
    assert.ok(transitRes.ok, `Transition in_transit échouée : HTTP ${transitRes.status}`);

    // Exécuter Playwright
    const pwCli = 'node_modules/@playwright/test/cli.js';
    execFileSync(process.execPath, [pwCli, 'test', '--config=apps/web/playwright.config.ts'], {
      env: {
        ...process.env,
        E2E_API_URL: apiUrl,
        E2E_WEB_URL: webUrl,
        E2E_ADMIN_EMAIL: adminEmail,
        E2E_ADMIN_PASSWORD: adminPassword,
        E2E_COURIER_EMAIL: courierEmail,
        E2E_COURIER_PASSWORD: courierPassword,
        E2E_ORDER_ID: order.id,
        E2E_VARIANT_ID: variantId
      },
      stdio: 'inherit'
    });
  } finally {
    for (const c of children) {
      if (!c.killed) c.kill('SIGTERM');
    }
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
  console.error('\nÉCHEC SUITE E2E PLAYWRIGHT T4 :', err);
  process.exit(1);
});
