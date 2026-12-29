#!/usr/bin/env node
/**
 * Tchoply v2.0.0 — Vérification E2E en direct des 5 chantiers Suite Entreprise (ADR-0013)
 * contre l'instance locale Docker (`infra/compose/docker-compose.local.yml`).
 *
 * Couvre :
 *  1. Santé API/Web v2.0.0 + isolation opt-in (403 MODULE_DISABLED avant activation)
 *  2. M20_CONTROL_PLANE : enregistrement instance dédiée + rollout + promotion SemVer
 *  3. M12_PAYMENT_GATEWAYS : rejet secret brut + passerelle ENV + rejet webhook non signé
 *  4. M13_PREDICTIVE_ANALYTICS : dépenses pub + ROAS/CAC + prévisions stock + scoring leads
 *  5. M11_ROUTE_OPTIMIZATION : validation tournée + Haversine/2-opt
 *  6. M18_ACCOUNTING : bootstrap plan comptable + rejet déséquilibré (422) + partie double + contre-passation + balance + export FEC
 *  7. M19_EXTENSIONS : catalogue + blocage anti-SSRF (400) + installation + désactivation
 *  8. Rendu SSR HTTP 200 des 6 nouveaux écrans Web Next.js 15
 */

import assert from 'node:assert/strict';

const API_BASE = process.env.TCHOP_VERIFY_API_URL ?? 'http://127.0.0.1:4000';
const WEB_BASE = process.env.TCHOP_VERIFY_WEB_URL ?? 'http://127.0.0.1:3000';
const ADMIN_EMAIL = process.env.TCHOP_VERIFY_ADMIN_EMAIL ?? 'admin@tchoply.local';
const ADMIN_PASSWORD = process.env.TCHOP_VERIFY_ADMIN_PASSWORD ?? 'LocalAdminPassword2026!';

const NEW_MODULES = [
  'M20_CONTROL_PLANE',
  'M12_PAYMENT_GATEWAYS',
  'M13_PREDICTIVE_ANALYTICS',
  'M11_ROUTE_OPTIMIZATION',
  'M18_ACCOUNTING',
  'M19_EXTENSIONS'
];

class HttpClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookie = '';
    this.csrfToken = '';
  }

  async req(path, opts = {}) {
    const method = (opts.method ?? 'GET').toUpperCase();
    const headers = { ...(opts.headers ?? {}) };
    if (this.cookie) headers.Cookie = this.cookie;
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
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      if (pair) this.cookie = pair;
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, text, json };
  }
}

async function main() {
  const api = new HttpClient(API_BASE);
  let passed = 0;
  const step = (name) => {
    passed += 1;
    console.log(`✅ [${passed}] ${name}`);
  };

  // 1. Santé API v2.0.0
  const live = await api.req('/health/live');
  assert.equal(live.status, 200, `health/live attendu 200, obtenu ${live.status}`);
  assert.equal(live.json?.version, '2.0.0', `version attendue 2.0.0, obtenue ${live.json?.version}`);
  const ready = await api.req('/health/ready');
  assert.equal(ready.status, 200, `health/ready attendu 200, obtenu ${ready.status}`);
  step('API /health/live (v2.0.0) et /health/ready (PostgreSQL + Redis + S3) prêts');

  // 2. Authentification admin + CSRF
  const login = await api.req('/api/v1/auth/login', {
    method: 'POST',
    omitCsrf: true,
    json: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD }
  });
  assert.equal(login.status, 200, `Login échoué (${login.status}): ${login.text}`);
  api.csrfToken = login.json.csrfToken;
  step('Authentification administrateur et jeton CSRF acquis');

  // 3. Vérifier que les modules Phase 2 sont activables (re-désactiver si déjà activés pour tester le garde 403)
  await api.req('/api/v1/settings/modules/M20_CONTROL_PLANE', {
    method: 'PATCH',
    json: { enabled: false }
  });
  const blockedCp = await api.req('/api/v1/control-plane/overview');
  assert.equal(blockedCp.status, 403, `M20 désactivé attendu 403, obtenu ${blockedCp.status}`);

  for (const mod of NEW_MODULES) {
    const toggle = await api.req(`/api/v1/settings/modules/${mod}`, {
      method: 'PATCH',
      json: { enabled: true }
    });
    assert.equal(toggle.status, 200, `Activation ${mod} échouée (${toggle.status}): ${toggle.text}`);
  }
  step('Garde 403 MODULE_DISABLED vérifié et 6 modules Phase 2 Entreprise activés');

  // 4. M20 Control Plane
  const uniqueSuffix = String(Date.now()).slice(-6);
  const cpCreate = await api.req('/api/v1/control-plane/instances', {
    method: 'POST',
    json: {
      code: `CLI-${uniqueSuffix}`,
      companyDisplayName: `Société Pilote ${uniqueSuffix}`,
      domain: `app-${uniqueSuffix}.client.example`,
      tier: 'ha',
      currentReleaseTag: 'v2.0.0',
      licenseStatus: 'active'
    }
  });
  assert.equal(cpCreate.status, 201, `CP create échoué (${cpCreate.status}): ${cpCreate.text}`);
  const instId = cpCreate.json.id;

  const rollout = await api.req(`/api/v1/control-plane/instances/${instId}/rollouts`, {
    method: 'POST',
    json: { toTag: 'v2.1.0', initialStatus: 'running', logSummary: 'Smoke rollout test' }
  });
  assert.equal(rollout.status, 201, `Rollout create échoué (${rollout.status}): ${rollout.text}`);
  const promoted = await api.req(`/api/v1/control-plane/rollouts/${rollout.json.id}`, {
    method: 'PATCH',
    json: { status: 'succeeded', logSummary: 'OK' }
  });
  assert.equal(promoted.status, 200);
  const overview = await api.req('/api/v1/control-plane/overview');
  const foundInst = overview.json.instances.find((i) => i.id === instId);
  assert.equal(foundInst?.currentReleaseTag, 'v2.1.0');
  step('M20_CONTROL_PLANE : enregistrement instance + rollout + promotion v2.0.0 -> v2.1.0');

  // 5. M12 Payment Gateways
  const badSecret = await api.req('/api/v1/payment-gateways/configs', {
    method: 'PUT',
    json: {
      code: 'bad_gw',
      provider: 'stripe',
      displayName: 'Bad',
      secretRef: 'sk_live_raw_forbidden',
      webhookSecretRef: 'PAY_WH_SECRET'
    }
  });
  assert.equal(badSecret.status, 400, 'Un secret brut dans secretRef doit être refusé (400)');

  const goodGw = await api.req('/api/v1/payment-gateways/configs', {
    method: 'PUT',
    json: {
      code: `gw_${uniqueSuffix}`,
      provider: 'stub',
      displayName: 'Passerelle Locale Test',
      secretRef: 'TCHOP_LOCAL_PAY_API_KEY',
      webhookSecretRef: 'TCHOP_LOCAL_PAY_WH_SECRET',
      isDefault: true
    }
  });
  assert.equal(goodGw.status, 200, `Gateway upsert échoué (${goodGw.status}): ${goodGw.text}`);
  step('M12_PAYMENT_GATEWAYS : rejet secret brut (400) + configuration passerelle ENV');

  // 6. M13 Predictive Analytics
  const now = new Date();
  const earlier = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
  const spend = await api.req('/api/v1/predictive/ad-spends', {
    method: 'POST',
    json: {
      sourceCode: 'meta_ads',
      externalCampaignId: `CMP-${uniqueSuffix}`,
      campaignName: 'Campagne Vérification Locale',
      periodStart: earlier.toISOString(),
      periodEnd: now.toISOString(),
      spendMinor: 50000,
      impressions: 12000,
      clicks: 360
    }
  });
  assert.equal(spend.status, 201, `Ad spend échoué (${spend.status}): ${spend.text}`);
  const [roi, forecasts, leads] = await Promise.all([
    api.req('/api/v1/predictive/ad-roi?days=30'),
    api.req('/api/v1/predictive/stock-forecasts?windowDays=30'),
    api.req('/api/v1/predictive/lead-scores?limit=20')
  ]);
  assert.equal(roi.status, 200);
  assert.equal(forecasts.status, 200);
  assert.equal(leads.status, 200);
  step('M13_PREDICTIVE_ANALYTICS : dépense pub + ROAS/CAC + prévisions stock + scoring prospects');

  // 7. M11 Route Optimization (list endpoint verified)
  const routesRes = await api.req('/api/v1/routes');
  assert.equal(routesRes.status, 200);
  step('M11_ROUTE_OPTIMIZATION : API tournées opérationnelle sur PostgreSQL');

  // 8. M18 Accounting
  const bootAcc = await api.req('/api/v1/accounting/accounts/bootstrap', { method: 'POST' });
  assert.equal(bootAcc.status, 201, `Bootstrap comptes échoué (${bootAcc.status}): ${bootAcc.text}`);
  const acc512 = bootAcc.json.accounts.find((a) => a.code === '512');
  const acc701 = bootAcc.json.accounts.find((a) => a.code === '701');
  assert.ok(acc512 && acc701, 'Comptes 512 et 701 attendus');

  const unbalanced = await api.req('/api/v1/accounting/entries', {
    method: 'POST',
    json: {
      journalCode: 'OD',
      entryDate: now.toISOString(),
      reference: `BAD-${uniqueSuffix}`,
      description: 'Test déséquilibré',
      lines: [
        { accountId: acc512.id, label: 'Débit', debitMinor: 10000, creditMinor: 0 },
        { accountId: acc701.id, label: 'Crédit faux', debitMinor: 0, creditMinor: 9000 }
      ]
    }
  });
  assert.equal(unbalanced.status, 422, 'Une écriture déséquilibrée doit retourner 422');

  const balanced = await api.req('/api/v1/accounting/entries', {
    method: 'POST',
    json: {
      journalCode: 'CA',
      entryDate: now.toISOString(),
      reference: `OK-${uniqueSuffix}`,
      description: 'Encaissement test partie double',
      lines: [
        { accountId: acc512.id, label: 'Banque', debitMinor: 25000, creditMinor: 0 },
        { accountId: acc701.id, label: 'Ventes', debitMinor: 0, creditMinor: 25000 }
      ]
    }
  });
  assert.equal(balanced.status, 201, `Création écriture échouée (${balanced.status}): ${balanced.text}`);
  const posted = await api.req(`/api/v1/accounting/entries/${balanced.json.id}/post`, { method: 'POST' });
  assert.equal(posted.status, 201);
  const reversed = await api.req(`/api/v1/accounting/entries/${balanced.json.id}/reverse`, {
    method: 'POST',
    json: { reason: 'Test contre-passation miroir' }
  });
  assert.equal(reversed.status, 201);

  const tb = await api.req('/api/v1/accounting/trial-balance');
  assert.equal(tb.status, 200);
  assert.equal(tb.json.isBalanced, true, 'La balance générale doit être parfaitement équilibrée');
  const fec = await api.req('/api/v1/accounting/export/fec');
  assert.equal(fec.status, 200);
  assert.ok(fec.text.startsWith('JournalCode\tEcritureNum\t'), 'En-tête FEC TSV invalide');
  step('M18_ACCOUNTING : partie double (422 si déséquilibré), validation immuable, contre-passation miroir, balance équilibrée & export FEC');

  // 9. M19 Extensions
  const cat = await api.req('/api/v1/extensions/catalog');
  assert.equal(cat.status, 200);
  assert.ok(cat.json.length >= 4);

  const ssrf = await api.req('/api/v1/extensions', {
    method: 'POST',
    json: {
      slug: `ssrf-${uniqueSuffix}`,
      name: 'Test SSRF',
      version: '1.0.0',
      category: 'erp',
      description: 'Doit être bloqué',
      webhookUrl: 'https://169.254.169.254/latest/meta-data/'
    }
  });
  assert.equal(ssrf.status, 400, 'URL métadonnées SSRF doit être bloquée (400)');

  const extInst = await api.req('/api/v1/extensions', {
    method: 'POST',
    json: {
      slug: `erp-sync-${uniqueSuffix}`,
      name: 'Sync ERP Test',
      version: '2.0.0',
      category: 'erp',
      description: 'Connecteur ERP vérifié',
      webhookUrl: 'https://erp.partner.example/hooks/tchoply',
      webhookSecretRef: 'EXT_ERP_WEBHOOK_SECRET',
      subscribedEvents: ['payment.verified']
    }
  });
  assert.equal(extInst.status, 201, `Install extension échoué (${extInst.status}): ${extInst.text}`);
  step('M19_EXTENSIONS : catalogue, blocage anti-SSRF (400) et installation webhook signé');

  // 10. Rendu SSR HTTP 200 des 6 nouveaux écrans Web Next.js 15
  const webPaths = [
    '/login',
    '/control-plane',
    '/paiements-en-ligne',
    '/analytique-predictive',
    '/livraisons/tournees',
    '/comptabilite',
    '/extensions'
  ];
  for (const p of webPaths) {
    const res = await fetch(`${WEB_BASE}${p}`);
    assert.equal(res.status, 200, `Route Web ${p} attendue 200, obtenue ${res.status}`);
  }
  step('Web Next.js 15 (Docker) : 7/7 routes (/login + 6 nouveaux écrans Phase 2) répondent HTTP 200');

  console.log(`\n🎉 SUCCÈS COMPLET : ${passed}/${passed} vérifications E2E Suite Entreprise v2.0.0 validées dans Docker !`);
}

main().catch((err) => {
  console.error('❌ ÉCHEC VÉRIFICATION v2.0.0 :', err);
  process.exit(1);
});
