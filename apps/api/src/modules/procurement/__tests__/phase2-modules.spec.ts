import { createHmac } from 'node:crypto';
import { ForbiddenException, UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { convertMinorUnitsDeterministic, MulticurrencyService } from '../../multicurrency/multicurrency.service';
import { StockTransfersService } from '../../stocks/stock-transfers.service';
import { OmnichannelService } from '../../whatsapp/omnichannel.service';
import { ProcurementService } from '../procurement.service';

const ADMIN_ACTOR = {
  userId: '00000000-0000-4000-8000-000000000010',
  email: 'admin@p2.invalid',
  fullName: 'Admin Phase 2',
  sessionId: 'sess-p2',
  roleCodes: ['admin'],
  permissions: ['procurement:view:all', 'procurement:manage:all', 'stocks:transfer:all', 'currencies:manage:all']
};

describe('Phase 2 (ADR-0012) — Modules activables par instance', () => {
  it('M16_PROCUREMENT : refuse l’accès tant que le module est désactivé et empêche la sur-réception', async () => {
    const prismaDisabled = {
      moduleActivation: { findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M16_PROCUREMENT', enabled: false }) }
    };
    const svcDisabled = new ProcurementService(
      prismaDisabled as never,
      {} as never,
      {} as never,
      { record: vi.fn() } as never,
      { enqueue: vi.fn() } as never
    );
    await expect(svcDisabled.listSuppliers()).rejects.toThrow(ForbiddenException);

    const ledgerMock = { applyMovementTx: vi.fn().mockResolvedValue({}) };
    const tx = {
      purchaseOrder: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'po-1',
          poNumber: 'PO-2026-000001',
          destinationLocationId: 'loc-1',
          status: 'ordered',
          currencyCode: 'EUR',
          currencyExponent: 2,
          lines: [
            { id: 'line-1', variantId: 'var-1', skuSnapshot: 'SKU-1', orderedQty: 10, receivedQty: 6, unitCostMinor: 1500 }
          ]
        }),
        update: vi.fn().mockResolvedValue({ id: 'po-1', status: 'received' })
      },
      purchaseOrderLine: { update: vi.fn().mockResolvedValue({}) },
      productPrice: { create: vi.fn().mockResolvedValue({}) }
    };
    const prismaActive = {
      moduleActivation: { findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M16_PROCUREMENT', enabled: true }) },
      $transaction: vi.fn((cb: (t: typeof tx) => Promise<unknown>) => cb(tx))
    };
    const svcActive = new ProcurementService(
      prismaActive as never,
      {} as never,
      ledgerMock as never,
      { record: vi.fn() } as never,
      { enqueue: vi.fn() } as never
    );

    // Sur-réception interdite (reliquat = 4, demandé = 5)
    await expect(
      svcActive.receivePurchaseOrder(
        'po-1',
        { lines: [{ lineId: 'line-1', quantityReceived: 5 }] },
        ADMIN_ACTOR,
        'corr-p2-1'
      )
    ).rejects.toThrow(/supérieure au reliquat/);

    // Réception exacte du reliquat (4) -> mouvement purchase_receipt + statut received
    const received = await svcActive.receivePurchaseOrder(
      'po-1',
      { lines: [{ lineId: 'line-1', quantityReceived: 4 }], updateCatalogCost: true },
      ADMIN_ACTOR,
      'corr-p2-2'
    );
    expect(received.status).toBe('received');
    expect(ledgerMock.applyMovementTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        movementType: 'purchase_receipt',
        deltaPhysical: 4,
        deltaReserved: 0
      })
    );
    expect(tx.productPrice.create).toHaveBeenCalledOnce();
  });

  it('M05_TRANSFERS : interdit de transférer du stock réservé et compense une annulation en transit', async () => {
    const ledgerMock = { applyMovementTx: vi.fn().mockResolvedValue({}) };
    const tx = {
      stockTransfer: {
        findUnique: vi.fn(),
        update: vi.fn().mockResolvedValue({ id: 'trf-1', status: 'cancelled' })
      },
      stockBalance: {
        findUnique: vi.fn().mockResolvedValue({ physicalQty: 10, reservedQty: 8 }) // disponible = 2
      }
    };
    const prisma = {
      moduleActivation: { findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M05_TRANSFERS', enabled: true }) },
      $transaction: vi.fn((cb: (t: typeof tx) => Promise<unknown>) => cb(tx))
    };
    const svc = new StockTransfersService(
      prisma as never,
      {} as never,
      ledgerMock as never,
      { record: vi.fn() } as never,
      { enqueue: vi.fn() } as never
    );

    // Tentative d'expédier 5 alors que seulement 2 sont disponibles (8 réservés) -> refus 422
    tx.stockTransfer.findUnique.mockResolvedValueOnce({
      id: 'trf-1',
      transferNumber: 'TRF-2026-000001',
      sourceLocationId: 'loc-a',
      destinationLocationId: 'loc-b',
      status: 'draft',
      reason: 'Rééquilibrage',
      lines: [{ variantId: 'var-1', quantity: 5 }]
    });
    await expect(svc.dispatchTransfer('trf-1', ADMIN_ACTOR, 'corr-trf-1')).rejects.toThrow(
      UnprocessableEntityException
    );

    // Annulation en transit -> mouvement compensatoire transfer_in vers source (conservation grand livre)
    tx.stockTransfer.findUnique.mockResolvedValueOnce({
      id: 'trf-1',
      transferNumber: 'TRF-2026-000001',
      sourceLocationId: 'loc-a',
      destinationLocationId: 'loc-b',
      status: 'in_transit',
      reason: 'Rééquilibrage',
      lines: [{ variantId: 'var-1', quantity: 2 }]
    });
    await svc.cancelTransfer('trf-1', ADMIN_ACTOR, 'corr-trf-2');
    expect(ledgerMock.applyMovementTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        locationId: 'loc-a',
        movementType: 'transfer_in',
        deltaPhysical: 2
      })
    );
  });

  it('M17_MULTICURRENCY : convertit de façon déterministe en unités mineures (direct & inverse)', async () => {
    // 100.00 EUR (10000 minor, exp=2) -> devise exp=0 au taux 655.957 => 65596
    expect(
      convertMinorUnitsDeterministic({
        amountMinor: 10000,
        fromExponent: 2,
        toExponent: 0,
        rateDecimal: 655.957
      })
    ).toBe(65596);

    const prisma = {
      moduleActivation: { findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M17_MULTICURRENCY', enabled: true }) },
      instanceCurrency: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ currencyCode: 'USD', exponent: 2 })
          .mockResolvedValueOnce({ currencyCode: 'EUR', exponent: 2 })
      },
      currencyRate: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(null) // pas de paire directe USD->EUR
          .mockResolvedValueOnce({
            baseCurrencyCode: 'EUR',
            quoteCurrencyCode: 'USD',
            rateDecimal: 1.25,
            effectiveAt: new Date('2026-12-29T00:00:00Z')
          }) // paire inverse EUR->USD = 1.25 => USD->EUR = 0.8
      }
    };
    const svc = new MulticurrencyService(prisma as never, { record: vi.fn() } as never);
    const conv = await svc.convertAmount({ amountMinor: 10000, from: 'USD', to: 'EUR' });
    expect(conv.convertedAmountMinor).toBe(8000);
    expect(conv.appliedRate).toBe(0.8);
  });

  it('M08_OMNICHANNEL : vérifie la signature HMAC Meta et déduplique Instagram DM', async () => {
    const secret = 'omni-secret-test';
    const prisma = {
      moduleActivation: { findUnique: vi.fn().mockResolvedValue({ moduleCode: 'M08_OMNICHANNEL', enabled: true }) },
      channelIntegration: {
        findUnique: vi.fn().mockResolvedValue({ id: 'int-ig-1', channel: 'instagram_dm', status: 'active' })
      },
      webhookInbox: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'inbox-1' }),
        create: vi.fn().mockResolvedValue({}),
        update: vi.fn().mockResolvedValue({})
      },
      conversation: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'conv-ig-1', assignedToId: null })
      },
      message: { create: vi.fn().mockResolvedValue({ id: 'msg-ig-1' }) },
      communicationConsent: { upsert: vi.fn() }
    };

    const crmMock = {
      findOrCreateByIdentity: vi.fn().mockResolvedValue({ contact: { id: 'cnt-1', assignedToId: null } })
    };
    const realtimeMock = { publish: vi.fn() };
    const svc = new OmnichannelService(
      prisma as never,
      crmMock as never,
      { enqueue: vi.fn() } as never,
      realtimeMock as never,
      { record: vi.fn() } as never,
      { META_APP_SECRET: secret, META_VERIFY_TOKEN: 'vt' } as never
    );

    const payload = {
      object: 'instagram',
      entry: [
        {
          id: 'ig-page-01',
          messaging: [
            {
              sender: { id: 'ig-user-999' },
              timestamp: 1735430000000,
              message: { mid: 'mid.ig.001', text: 'Bonjour depuis Instagram' }
            }
          ]
        }
      ]
    };
    const raw = JSON.stringify(payload);
    const sig = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;

    await expect(
      svc.ingestMetaOmnichannelWebhook({
        rawBody: raw,
        signatureHeader: 'sha256=bad',
        payload,
        correlationId: 'corr-ig-0'
      })
    ).rejects.toThrow(UnauthorizedException);

    const first = await svc.ingestMetaOmnichannelWebhook({
      rawBody: raw,
      signatureHeader: sig,
      payload,
      correlationId: 'corr-ig-1'
    });
    expect(first).toEqual({ accepted: 1, deduplicated: 0 });
    expect(realtimeMock.publish).toHaveBeenCalledOnce();

    const replay = await svc.ingestMetaOmnichannelWebhook({
      rawBody: raw,
      signatureHeader: sig,
      payload,
      correlationId: 'corr-ig-2'
    });
    expect(replay).toEqual({ accepted: 0, deduplicated: 1 });
  });
});
