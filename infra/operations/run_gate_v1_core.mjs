#!/usr/bin/env node
/**
 * Script exécutable de vérification de la Gate V1 Core (Doc 08 §2.2 — E2E-CORE-01 & V1..V8).
 * Exécute des appels HTTP réels contre l'API Tchoply connectée à PostgreSQL, Redis et MinIO S3.
 */
import { createHmac, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';

const API_BASE = process.env.GATE_API_BASE_URL ?? 'http://127.0.0.1:4000';
const ADMIN_EMAIL = process.env.BOOTSTRAP_ADMIN_EMAIL ?? 'admin@gate.invalid';
const ADMIN_PASSWORD = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? 'AdminGatePass!2026';
const META_APP_SECRET = process.env.META_APP_SECRET ?? 'gate-meta-app-secret-2026';

// PNG minimal valide 1x1 (octets magiques authentiques pour upload MinIO S3)
const VALID_1X1_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex'
);

class ApiSession {
  constructor(label) {
    this.label = label;
    this.cookie = '';
    this.csrfToken = '';
    this.actor = null;
  }

  async req(path, opts = {}) {
    const method = (opts.method ?? 'GET').toUpperCase();
    const headers = { ...(opts.headers ?? {}) };
    if (this.cookie) headers['Cookie'] = this.cookie;
    if (method !== 'GET' && method !== 'HEAD' && this.csrfToken && !opts.omitCsrf) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    let body = opts.body;
    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.json);
    }

    const res = await fetch(`${API_BASE}${path}`, { method, headers, body });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    for (const raw of setCookie) {
      const pair = raw.split(';')[0];
      if (pair) this.cookie = pair;
    }

    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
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

    return { status: res.status, data: parsed };
  }

  async login(email, password) {
    const res = await this.req('/api/v1/auth/login', {
      method: 'POST',
      json: { email, password, deviceContext: `gate-e2e-${this.label}` }
    });
    this.csrfToken = res.data.csrfToken;
    this.actor = res.data.actor;
    return res.data;
  }
}

const checks = [];
async function step(id, title, fn) {
  const start = Date.now();
  await fn();
  const ms = Date.now() - start;
  checks.push({ id, title, status: 'PASS', ms });
  console.log(`✔ [${id}] ${title} (${ms} ms)`);
}

async function runGate() {
  const admin = new ApiSession('admin');
  const sales = new ApiSession('sales_rep');
  const stockMgr = new ApiSession('stock_manager');
  const logistics = new ApiSession('logistics_manager');
  const courier = new ApiSession('courier');
  const accountant = new ApiSession('accountant');

  const ctx = {};

  await step('S3-BUCKET', 'Vérification / création automatique du bucket S3 privé sur MinIO', async () => {
    const s3 = new S3Client({
      endpoint: process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9000',
      region: process.env.S3_REGION ?? 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID ?? 'tchoply_minio_admin',
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? 'tchoply_minio_password'
      }
    });
    const bucket = process.env.S3_BUCKET ?? 'tchoply-gate';
    try {
      await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    }
  });

  await step('HEALTH', 'Sonde /health/ready (PostgreSQL + Redis + MinIO S3)', async () => {
    const res = await admin.req('/health/ready', { expectStatus: 200 });
    assert.equal(res.data.status, 'ready');
  });

  await step('AUTH-CSRF', 'Connexion Admin, session PostgreSQL et rejet mutation sans CSRF (403)', async () => {
    await admin.login(ADMIN_EMAIL, ADMIN_PASSWORD);
    await admin.req('/api/v1/settings/profile', {
      method: 'PATCH',
      omitCsrf: true,
      json: { displayName: 'ShouldFail' },
      expectStatus: 403
    });
    await admin.req('/api/v1/settings/profile', {
      method: 'PATCH',
      json: { displayName: 'Tchoply Gate Instance', currencyCode: 'USD', currencyExponent: 2, currencySymbol: '$' }
    });
  });

  await step('RBAC-USERS', 'Création et connexion des 5 rôles métier terrain (Commercial, Stock, Logistique, Livreur, Comptable)', async () => {
    const suffix = Date.now();
    const staff = [
      { key: 'sales', email: `sales.${suffix}@gate.invalid`, fullName: 'Commercial Gate', role: 'sales_rep', session: sales },
      { key: 'stock', email: `stock.${suffix}@gate.invalid`, fullName: 'Stock Gate', role: 'stock_manager', session: stockMgr },
      { key: 'logistics', email: `log.${suffix}@gate.invalid`, fullName: 'Logistique Gate', role: 'logistics_manager', session: logistics },
      { key: 'courier', email: `courier.${suffix}@gate.invalid`, fullName: 'Livreur Gate', role: 'courier', session: courier },
      { key: 'accountant', email: `acc.${suffix}@gate.invalid`, fullName: 'Comptable Gate', role: 'accountant', session: accountant }
    ];

    for (const s of staff) {
      const created = await admin.req('/api/v1/admin/users', {
        method: 'POST',
        json: {
          email: s.email,
          fullName: s.fullName,
          password: 'StaffGatePass!2026',
          roleCodes: [s.role]
        }
      });
      ctx[`${s.key}UserId`] = created.data.id;
      await s.session.login(s.email, 'StaffGatePass!2026');
    }

    // Cloisonnement RBAC négatif (V6) : livreur bloqué sur catalogue, rapports et finances globaux
    await courier.req('/api/v1/catalog/products', { expectStatus: 403 });
    await courier.req('/api/v1/reports/dashboard', { expectStatus: 403 });
    await courier.req('/api/v1/cash/discrepancies', { expectStatus: 403 });
  });

  await step('CATALOG-STOCK', 'Produit, tarif vente/coût (masquage coût commercial), zone livraison & stock initial = 10', async () => {
    const zone = await admin.req('/api/v1/settings/delivery-zones', {
      method: 'PUT',
      json: { code: `ZONE_A_${Date.now() % 10000}`, name: 'Zone Centre', defaultFeeMinor: 500, currencyCode: 'USD' }
    });
    ctx.zoneId = zone.data.id;

    const sku = `SKU-GATE-${Date.now() % 100000}`;
    const prod = await admin.req('/api/v1/catalog/products', {
      method: 'POST',
      json: { reference: sku, name: 'Article Test Gate V1', defaultSku: sku, lowStockThreshold: 2 }
    });
    ctx.variantId = prod.data.variants[0].id;

    await admin.req(`/api/v1/catalog/variants/${ctx.variantId}/prices`, {
      method: 'POST',
      json: { priceType: 'sale', amountMinor: 5000, currencyCode: 'USD', currencyExponent: 2 }
    });
    await admin.req(`/api/v1/catalog/variants/${ctx.variantId}/prices`, {
      method: 'POST',
      json: { priceType: 'cost', amountMinor: 3000, currencyCode: 'USD', currencyExponent: 2 }
    });

    // V6 : le commercial ne reçoit jamais le prix de coût
    const salesCatalog = await sales.req(`/api/v1/catalog/products?search=${encodeURIComponent(sku)}`);
    const salesPrices = salesCatalog.data.items[0].variants[0].prices;
    assert.equal(salesPrices.some((p) => p.priceType === 'cost'), false, 'Fuite du prix cost vers le commercial !');

    const locs = await stockMgr.req('/api/v1/stocks/locations');
    ctx.mainLocationId = locs.data[0].id;

    await stockMgr.req('/api/v1/stocks/entries', {
      method: 'POST',
      json: { variantId: ctx.variantId, locationId: ctx.mainLocationId, quantity: 10, reason: 'Stock initial Gate V1' }
    });
  });

  await step('E2E-1-WHA', 'Webhook Meta WhatsApp signé HMAC + rejet signature falsifiée + déduplication QA-WF-10', async () => {
    const phoneNumberId = `pn-gate-${Date.now()}`;
    await admin.req('/api/v1/whatsapp/integrations', {
      method: 'PUT',
      json: {
        accountExternalId: 'waba-gate',
        phoneNumberId,
        displayPhone: '+000600000000',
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
                contacts: [{ wa_id: '000600000042', profile: { name: 'Prospect Gate E2E' } }],
                messages: [
                  {
                    id: `wamid.gate.${Date.now()}`,
                    from: '+000600000042',
                    type: 'text',
                    text: { body: 'Bonjour, je souhaite commander 2 articles.' }
                  }
                ]
              }
            }
          ]
        }
      ]
    };
    const raw = JSON.stringify(payload);
    const validSig = `sha256=${createHmac('sha256', META_APP_SECRET).update(raw).digest('hex')}`;

    // Rejet signature invalide
    await admin.req('/webhooks/meta/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=invalid' },
      body: raw,
      expectStatus: 401
    });

    // Premier envoi valide
    const first = await admin.req('/webhooks/meta/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': validSig },
      body: raw,
      expectStatus: 200
    });
    assert.equal(first.data.accepted, 1);

    // Rejeu identique -> dédupliqué (QA-WF-10)
    const replay = await admin.req('/webhooks/meta/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': validSig },
      body: raw,
      expectStatus: 200
    });
    assert.equal(replay.data.deduplicated, 1);

    const convs = await admin.req('/api/v1/conversations');
    ctx.conversationId = convs.data[0].id;
    ctx.contactId = convs.data[0].contactId;

    // Affecter le contact et la conversation au commercial
    await admin.req(`/api/v1/contacts/${ctx.contactId}/assign`, {
      method: 'POST',
      json: { assignedToId: ctx.salesUserId, reason: 'Prise en charge Gate' }
    });
    await admin.req(`/api/v1/conversations/${ctx.conversationId}/assign`, {
      method: 'POST',
      json: { assignedToId: ctx.salesUserId, reason: 'Affectation Gate' }
    });
  });

  await step('E2E-2-TAKEOVER-ORDER', 'Reprise humaine 1 clic, brouillon serveur, confirmation atomique + réservation stock', async () => {
    const tk = await sales.req(`/api/v1/conversations/${ctx.conversationId}/takeover`, {
      method: 'POST',
      json: { reason: 'Reprise commerciale E2E' }
    });
    assert.equal(tk.data.controlMode, 'human_active');

    const draft = await sales.req('/api/v1/orders', {
      method: 'POST',
      json: {
        contactId: ctx.contactId,
        conversationId: ctx.conversationId,
        deliveryZoneId: ctx.zoneId,
        deliveryAddress: '10 Avenue Principale',
        lines: [{ variantId: ctx.variantId, locationId: ctx.mainLocationId, quantity: 2 }]
      }
    });
    ctx.orderId = draft.data.id;
    assert.equal(draft.data.totalMinor, 10500); // 2 * 5000 + 500 frais

    await sales.req(`/api/v1/orders/${ctx.orderId}/present-summary`, { method: 'POST' });

    const confirmed = await sales.req(`/api/v1/orders/${ctx.orderId}/confirm`, {
      method: 'POST',
      json: { expectedSummaryRevision: 1, idempotencyKey: `gate-confirm-${ctx.orderId}` }
    });
    assert.equal(confirmed.data.order.status, 'confirmed');
    assert.ok(confirmed.data.order.orderNumber);

    // Stock doit afficher physical=10, reserved=2, available=8
    const balances = await stockMgr.req(`/api/v1/stocks/balances?variantId=${ctx.variantId}`);
    assert.equal(balances.data[0].physicalQty, 10);
    assert.equal(balances.data[0].reservedQty, 2);
    assert.equal(balances.data[0].availableQty, 8);
  });

  await step('E2E-3-PREP-MISSION', 'Préparation stock (preparing -> ready) et création/affectation mission livraison', async () => {
    // Stock manager interdit de confirmer une commande (V6)
    await stockMgr.req(`/api/v1/orders/${ctx.orderId}/cancel`, {
      method: 'POST',
      json: { reason: 'Interdit' },
      expectStatus: 403
    });

    await stockMgr.req(`/api/v1/orders/${ctx.orderId}/prepare`, { method: 'POST' });
    await stockMgr.req(`/api/v1/orders/${ctx.orderId}/ready`, { method: 'POST' });

    const mission = await logistics.req('/api/v1/deliveries/missions', {
      method: 'POST',
      json: { orderId: ctx.orderId, courierUserId: ctx.courierUserId, requiredProofTypes: ['photo'] }
    });
    ctx.missionId = mission.data.id;
    assert.equal(mission.data.status, 'assigned');
  });

  await step('E2E-4-PWA-OFFLINE-SYNC', 'Upload preuve PNG vers MinIO S3 + sync PWA (delivered + cash declared) + rejeu idempotent QA-WF-04/07', async () => {
    const form = new FormData();
    form.append('category', 'delivery_proof');
    form.append('file', new Blob([VALID_1X1_PNG], { type: 'image/png' }), 'preuve-livraison.png');
    const uploaded = await courier.req('/api/v1/media/upload', { method: 'POST', body: form });
    const proofMediaId = uploaded.data.id;

    // 1. Démarrage tournée
    const opTransit = randomUUID();
    const res1 = await courier.req('/api/v1/deliveries/sync', {
      method: 'POST',
      json: {
        operations: [
          {
            missionId: ctx.missionId,
            clientOperationUuid: opTransit,
            expectedVersion: 1,
            toStatus: 'in_transit'
          }
        ]
      }
    });
    assert.equal(res1.data.results[0].outcome, 'confirmed');

    // 2. Livraison avec preuve + encaissement déclaré 10500
    const opDelivered = randomUUID();
    const deliveredBatch = {
      operations: [
        {
          missionId: ctx.missionId,
          clientOperationUuid: opDelivered,
          expectedVersion: 2,
          toStatus: 'delivered',
          proofs: [{ proofType: 'photo', mediaAssetId: proofMediaId }],
          declaredPayment: { paymentMethodCode: 'cash', amountMinor: 10500 }
        }
      ]
    };

    const res2 = await courier.req('/api/v1/deliveries/sync', { method: 'POST', json: deliveredBatch });
    assert.equal(res2.data.results[0].outcome, 'confirmed');
    ctx.paymentId = res2.data.results[0].declaredPaymentId;
    assert.ok(ctx.paymentId);

    // 3. Rejeu exact du même lot hors-ligne (QA-WF-04) -> already_processed, 1 seule sortie stock
    const replay = await courier.req('/api/v1/deliveries/sync', { method: 'POST', json: deliveredBatch });
    assert.equal(replay.data.results[0].outcome, 'already_processed');

    // Vérifier stock physique = 8, réservé = 0, disponible = 8
    const balances = await stockMgr.req(`/api/v1/stocks/balances?variantId=${ctx.variantId}`);
    assert.equal(balances.data[0].physicalQty, 8);
    assert.equal(balances.data[0].reservedQty, 0);
    assert.equal(balances.data[0].availableQty, 8);

    // Vérifier paiement déclaré NON vérifié (QA-WF-07)
    const finSummary = await accountant.req(`/api/v1/payments/orders/${ctx.orderId}/summary`);
    assert.equal(finSummary.data.declaredPendingMinor, 10500);
    assert.equal(finSummary.data.verifiedPaidMinor, 0);
    assert.equal(finSummary.data.remainingDueMinor, 10500);
  });

  await step('E2E-5-REMITTANCE', 'Remise de caisse livreur, séparation des tâches, validation comptable & anti-double-remise QA-WF-08', async () => {
    const remit = await courier.req('/api/v1/cash/remittances', {
      method: 'POST',
      json: { paymentIds: [ctx.paymentId], declaredAmountMinor: 10500 }
    });
    ctx.remittanceId = remit.data.id;

    // Livreur ne peut pas valider sa propre remise
    await courier.req(`/api/v1/cash/remittances/${ctx.remittanceId}/validate`, {
      method: 'POST',
      json: { observedAmountMinor: 10500 },
      expectStatus: 403
    });

    // Validation comptable
    const validated = await accountant.req(`/api/v1/cash/remittances/${ctx.remittanceId}/validate`, {
      method: 'POST',
      json: { observedAmountMinor: 10500 }
    });
    assert.equal(validated.data.remittance.status, 'validated');

    // Anti-double-remise (QA-WF-08)
    await courier.req('/api/v1/cash/remittances', {
      method: 'POST',
      json: { paymentIds: [ctx.paymentId], declaredAmountMinor: 10500 },
      expectStatus: 409
    });

    const finSummary = await accountant.req(`/api/v1/payments/orders/${ctx.orderId}/summary`);
    assert.equal(finSummary.data.verifiedPaidMinor, 10500);
    assert.equal(finSummary.data.remainingDueMinor, 0);
  });

  await step('E2E-6-DASHBOARD-RECONCILE-PORTABILITY', 'Tableau de bord exact, réconciliation grand livre stock & export portabilité S3', async () => {
    const dash = await admin.req('/api/v1/reports/dashboard');
    assert.ok(dash.data.commercial.confirmedRevenueMinor >= 10500);
    assert.ok(dash.data.finances.verifiedCollectedMinor >= 10500);
    assert.equal(dash.data.finances.declaredPendingMinor, 0);

    const reconcile = await admin.req('/api/v1/stocks/reconcile');
    assert.equal(reconcile.data.isConsistent, true);
    assert.equal(reconcile.data.drifts.length, 0);

    const exp = await admin.req('/api/v1/exports/portability', { method: 'POST', json: { format: 'json' } });
    assert.equal(exp.data.job.status, 'completed');
    const dl = await admin.req(`/api/v1/exports/${exp.data.job.id}/download`);
    assert.ok(dl.data.url.includes('tchoply-gate'));
  });

  console.log('\n======================================================');
  console.log(`GATE V1 CORE E2E : ${checks.length}/${checks.length} CONTRÔLES PASSÉS`);
  console.log('======================================================');
}

runGate().catch((err) => {
  console.error('\nÉCHEC GATE V1 CORE :', err);
  process.exit(1);
});
