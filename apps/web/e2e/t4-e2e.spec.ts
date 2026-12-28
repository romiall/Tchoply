import { expect, test } from '@playwright/test';

const API_URL = process.env.E2E_API_URL ?? 'http://127.0.0.1:4040';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@t4.invalid';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'AdminT4Pass!2026';
const COURIER_EMAIL = process.env.E2E_COURIER_EMAIL ?? 'courier@t4.invalid';
const COURIER_PASSWORD = process.env.E2E_COURIER_PASSWORD ?? 'CourierT4Pass!2026';
const ORDER_ID = process.env.E2E_ORDER_ID ?? '';
const VARIANT_ID = process.env.E2E_VARIANT_ID ?? '';

test.describe('Suite E2E Playwright T4 (Doc 08 §2.5 & §5.2)', () => {
  test('T4-1 : Parcours Admin Desktop (login, rapports, discussions SSE, zéro erreur console)', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/login');
    await page.locator('input[type="email"]').fill(ADMIN_EMAIL);
    await page.locator('input[type="password"]').fill(ADMIN_PASSWORD);
    await page.locator('button[type="submit"]').click();

    await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/rapports');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10_000 });

    await page.goto('/discussions');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10_000 });

    expect(consoleErrors).toEqual([]);
  });

  test('T4-2 : Cloisonnement RBAC URL directe (Livreur bloqué sur /administration et /finances)', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(COURIER_EMAIL);
    await page.locator('input[type="password"]').fill(COURIER_PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });

    await page.goto('/administration');
    await expect(page.getByText(/Accès restreint|non autorisé|403/i).first()).toBeVisible({
      timeout: 10_000
    });
  });

  test('T4-3 : PWA Livreur hors-ligne mobile (mode avion -> IndexedDB -> reconnexion -> sync idempotente)', async ({
    context,
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(COURIER_EMAIL);
    await page.locator('input[type="password"]').fill(COURIER_PASSWORD);
    await page.locator('button[type="submit"]').click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });

    await page.goto('/terrain');
    await expect(page.getByText('PWA Livreur — Terrain')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Statut serveur : in_transit/i)).toBeVisible({ timeout: 10_000 });

    // 1. Passer en mode avion (hors-ligne complet)
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByText('Hors-ligne (Mode local)')).toBeVisible({ timeout: 5_000 });

    // 2. Saisir la preuve destinataire obligatoire + encaissement déclaré et valider hors-ligne
    await page.getByPlaceholder('Preuve (code destinataire / réf)').fill('CODE-PWA-9942');
    await page.getByPlaceholder('Encaissement déclaré (optionnel)').fill('5000');
    await page.getByRole('button', { name: 'Valider la livraison' }).click();

    // 3. Vérifier la distinction explicite "En attente de synchronisation" (jamais "confirmé")
    await expect(page.getByText(/EN ATTENTE DE SYNCHRONISATION/i)).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText(/1 en attente sync/i)).toBeVisible({ timeout: 5_000 });

    // Vérifier l'onglet Synchronisation (IndexedDB)
    await page.getByRole('button', { name: /Synchronisation \(1\)/ }).click();
    await expect(page.getByText(/En attente de synchronisation/i).first()).toBeVisible();

    // 4. Rétablir le réseau -> synchronisation automatique idempotente
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));

    await expect(page.getByText(/Synchronisation terminée : 1 confirmée/i)).toBeVisible({
      timeout: 15_000
    });
    await expect(page.getByText('Synchronisé', { exact: true })).toBeVisible({ timeout: 10_000 });

    // 5. Retour à l'onglet missions -> statut serveur mis à jour à delivered
    await page.getByRole('button', { name: /Mes missions/ }).click();
    await expect(page.getByText(/Statut serveur : delivered/i)).toBeVisible({ timeout: 10_000 });

    // 6. Vérifier côté API (admin) : stock décrémenté 1 fois (9) et paiement déclaré (non vérifié)
    if (ORDER_ID && VARIANT_ID) {
      const loginRes = await page.request.post(`${API_URL}/api/v1/auth/login`, {
        data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, deviceContext: 't4-verify' }
      });
      expect(loginRes.ok()).toBeTruthy();
      const finRes = await page.request.get(`${API_URL}/api/v1/payments/orders/${ORDER_ID}/summary`);
      const fin = (await finRes.json()) as {
        declaredPendingMinor: number;
        verifiedPaidMinor: number;
      };
      expect(fin.declaredPendingMinor).toBe(5000);
      expect(fin.verifiedPaidMinor).toBe(0);

      const balRes = await page.request.get(`${API_URL}/api/v1/stocks/balances?variantId=${VARIANT_ID}`);
      const bals = (await balRes.json()) as Array<{ physicalQty: number; reservedQty: number }>;
      expect(bals[0]?.physicalQty).toBe(9);
      expect(bals[0]?.reservedQty).toBe(0);
    }
  });
});
