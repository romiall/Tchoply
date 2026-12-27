import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import { IdempotencyService } from '../../../common/idempotency/idempotency.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { NumberingService } from '../../settings/numbering.service';
import type { SettingsService } from '../../settings/settings.service';
import type { StockLedgerService } from '../../stocks/stock-ledger.service';
import { OrdersService } from '../orders.service';

const SALES_ACTOR: AuthenticatedActor = {
  userId: 'usr-sales-1',
  email: 'sales@instance.invalid',
  fullName: 'Commercial',
  sessionId: 'sess-sales',
  roleCodes: ['sales_manager'],
  permissions: ['orders:view:all', 'orders:create:all', 'orders:confirm:all', 'orders:cancel:all', 'stocks:approve:all']
};

function createOrderHarness(opts: {
  orderStatus: 'awaiting_confirmation' | 'confirmed' | 'delivered';
  snapshotUnitPrice: number;
  liveUnitPrice: number;
  productStatus?: 'active' | 'archived';
}) {
  const orderState = {
    id: 'ord-1',
    orderNumber: opts.orderStatus === 'awaiting_confirmation' ? null : 'ORD-2026-000001',
    contactId: 'cnt-1',
    status: opts.orderStatus,
    returnStatus: 'none' as 'none' | 'partial' | 'full',
    summaryRevision: 1,
    currencyCode: 'USD',
    currencyExponent: 2,
    subtotalMinor: opts.snapshotUnitPrice * 2,
    discountMinor: 0,
    deliveryFeeMinor: 0,
    totalMinor: opts.snapshotUnitPrice * 2,
    deliveryZoneId: null,
    createdById: SALES_ACTOR.userId,
    assignedToId: SALES_ACTOR.userId,
    lines: [
      {
        id: 'ol-1',
        variantId: 'var-1',
        locationId: 'loc-1',
        skuSnapshot: 'SKU-01',
        productNameSnapshot: 'Produit Test',
        quantity: 2,
        unitPriceMinor: opts.snapshotUnitPrice,
        priceTypeSnapshot: 'sale' as const,
        discountMinor: 0,
        lineTotalMinor: opts.snapshotUnitPrice * 2,
        sortOrder: 0
      }
    ],
    returns: [] as Array<{
      id: string;
      returnNumber: string;
      orderId: string;
      status: 'requested' | 'inspected' | 'restocked' | 'rejected';
      lines: Array<{
        id: string;
        orderLineId: string;
        variantId: string;
        locationId: string;
        quantityReturned: number;
        itemCondition: 'resellable' | 'damaged' | 'defective';
        restockApproved: boolean;
      }>;
    }>
  };

  const idempStore = new Map<string, Record<string, unknown>>();
  const activeReservations = opts.orderStatus === 'confirmed' ? [{ id: 'res-1', status: 'active' }] : [];

  const tx = {
    companyProfile: { findUnique: vi.fn(async () => ({ currencyCode: 'USD', currencyExponent: 2 })) },
    stockLocation: { findFirst: vi.fn(async () => ({ id: 'loc-1' })) },
    productVariant: {
      findUnique: vi.fn(async () => ({
        id: 'var-1',
        sku: 'SKU-01',
        isIndivisible: true,
        status: 'active',
        product: { name: 'Produit Test', status: opts.productStatus ?? 'active' },
        prices: [
          {
            id: 'p-live',
            priceType: 'sale',
            amountMinor: opts.liveUnitPrice,
            currencyCode: 'USD',
            currencyExponent: 2,
            validFrom: new Date('2026-01-01T00:00:00Z'),
            validTo: null
          }
        ]
      }))
    },
    salesOrder: {
      findUnique: vi.fn(async () => orderState),
      update: vi.fn(async ({ data }: { data: Partial<typeof orderState> }) => {
        Object.assign(orderState, data);
        return orderState;
      })
    },
    contact: { updateMany: vi.fn(async () => ({ count: 1 })) },
    orderTransition: { create: vi.fn(async () => ({})) },
    stockReservation: { findMany: vi.fn(async () => activeReservations) },
    orderReturn: {
      create: vi.fn(async ({ data }: { data: {
        returnNumber: string;
        orderId: string;
        lines: { create: Array<{ orderLineId: string; variantId: string; locationId: string; quantityReturned: number; itemCondition: 'resellable'; restockApproved: boolean }> };
      } }) => {
        const ret = {
          id: 'ret-1',
          returnNumber: data.returnNumber,
          orderId: data.orderId,
          status: 'requested' as const,
          lines: data.lines.create.map((l, idx) => ({ id: `rl-${idx + 1}`, ...l }))
        };
        orderState.returns.push(ret);
        return ret;
      }),
      findUnique: vi.fn(async () => {
        const ret = orderState.returns[0];
        return ret ? { ...ret, order: orderState } : null;
      }),
      update: vi.fn(async ({ data }: { data: { status: 'restocked' | 'rejected' } }) => {
        orderState.returns[0]!.status = data.status;
        return orderState.returns[0]!;
      })
    },
    orderReturnLine: {
      update: vi.fn(async () => ({}))
    }
  };

  const prisma = {
    ...tx,
    $transaction: vi.fn(async <T>(cb: (t: typeof tx) => Promise<T>) => cb(tx)),
    idempotencyRecord: {
      findUnique: vi.fn(async ({ where }: { where: { scope_idempotencyKey: { scope: string; idempotencyKey: string } } }) =>
        idempStore.get(`${where.scope_idempotencyKey.scope}:${where.scope_idempotencyKey.idempotencyKey}`) ?? null
      ),
      upsert: vi.fn(async ({ where, create }: { where: { scope_idempotencyKey: { scope: string; idempotencyKey: string } }; create: Record<string, unknown> }) => {
        const key = `${where.scope_idempotencyKey.scope}:${where.scope_idempotencyKey.idempotencyKey}`;
        const rec = { id: key, ...create };
        idempStore.set(key, rec);
        return rec;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const rec = { ...idempStore.get(where.id), ...data };
        idempStore.set(where.id, rec);
        return rec;
      })
    }
  };

  const stockLedger = {
    reserveForOrderTx: vi.fn(async () => ({ id: 'res-new-1', isBackorderOverride: false })),
    releaseReservationTx: vi.fn(async () => ({ released: true })),
    applyMovementTx: vi.fn(async () => ({ id: 'mov-return-1' }))
  };
  let seq = 0;
  const numbering = {
    allocateNextNumber: vi.fn(async (docType: string) => {
      seq += 1;
      return `${docType === 'order_return' ? 'RET' : 'ORD'}-2026-${String(seq).padStart(6, '0')}`;
    })
  };
  const idempotency = new IdempotencyService(prisma as unknown as PrismaService);
  const outbox = { enqueue: vi.fn(async () => ({})) };
  const audit = { record: vi.fn(async () => ({})) };

  const service = new OrdersService(
    prisma as unknown as PrismaService,
    stockLedger as unknown as StockLedgerService,
    numbering as unknown as NumberingService,
    idempotency,
    { getSettingValue: vi.fn(async () => false) } as unknown as SettingsService,
    audit as unknown as AuditService,
    outbox as unknown as OutboxService
  );

  return { service, orderState, stockLedger, numbering, outbox };
}

describe('EP-06 — OrdersService : confirmation atomique, QA-WF-02, annulation & retours', () => {
  it('QA-WF-02 : détecte un changement de prix après récapitulatif et refuse la confirmation sans numéroter ni réserver', async () => {
    const { service, stockLedger, numbering } = createOrderHarness({
      orderStatus: 'awaiting_confirmation',
      snapshotUnitPrice: 10000,
      liveUnitPrice: 12500
    });

    await expect(
      service.confirmOrder(
        'ord-1',
        { expectedSummaryRevision: 1, idempotencyKey: 'confirm-key-price-change' },
        SALES_ACTOR,
        'corr-wf02'
      )
    ).rejects.toThrow(ConflictException);

    expect(stockLedger.reserveForOrderTx).not.toHaveBeenCalled();
    expect(numbering.allocateNextNumber).not.toHaveBeenCalled();
  });

  it('refuse la confirmation si un produit a été archivé entre le brouillon et la confirmation', async () => {
    const { service, stockLedger, numbering } = createOrderHarness({
      orderStatus: 'awaiting_confirmation',
      snapshotUnitPrice: 10000,
      liveUnitPrice: 10000,
      productStatus: 'archived'
    });

    await expect(
      service.confirmOrder(
        'ord-1',
        { expectedSummaryRevision: 1, idempotencyKey: 'confirm-key-archived' },
        SALES_ACTOR,
        'corr-arch'
      )
    ).rejects.toThrow(BadRequestException);

    expect(stockLedger.reserveForOrderTx).not.toHaveBeenCalled();
    expect(numbering.allocateNextNumber).not.toHaveBeenCalled();
  });

  it('confirme atomiquement puis rejoue idempotemment un double-clic sans second numéro ni seconde réservation', async () => {
    const { service, stockLedger, numbering, outbox } = createOrderHarness({
      orderStatus: 'awaiting_confirmation',
      snapshotUnitPrice: 10000,
      liveUnitPrice: 10000
    });

    const first = await service.confirmOrder(
      'ord-1',
      { expectedSummaryRevision: 1, idempotencyKey: 'confirm-key-idempotent-01' },
      SALES_ACTOR,
      'corr-conf-1'
    );
    const second = await service.confirmOrder(
      'ord-1',
      { expectedSummaryRevision: 1, idempotencyKey: 'confirm-key-idempotent-01' },
      SALES_ACTOR,
      'corr-conf-2'
    );

    expect(first.replayed).toBe(false);
    expect(first.order.orderNumber).toBe('ORD-2026-000001');
    expect(second.replayed).toBe(true);
    expect(second.order.orderNumber).toBe('ORD-2026-000001');
    expect(stockLedger.reserveForOrderTx).toHaveBeenCalledTimes(1);
    expect(numbering.allocateNextNumber).toHaveBeenCalledTimes(1);
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it('QA-WF-03 : libère la réservation sur annulation avant livraison et interdit l’annulation simple après delivered', async () => {
    const confirmedHarness = createOrderHarness({
      orderStatus: 'confirmed',
      snapshotUnitPrice: 10000,
      liveUnitPrice: 10000
    });
    const cancelled = await confirmedHarness.service.cancelOrder(
      'ord-1',
      'Client a annulé avant départ',
      SALES_ACTOR,
      'corr-cancel-1'
    );
    expect(cancelled.order.status).toBe('cancelled');
    expect(cancelled.releasedReservations).toBe(1);
    expect(confirmedHarness.stockLedger.releaseReservationTx).toHaveBeenCalledTimes(1);

    const deliveredHarness = createOrderHarness({
      orderStatus: 'delivered',
      snapshotUnitPrice: 10000,
      liveUnitPrice: 10000
    });
    await expect(
      deliveredHarness.service.cancelOrder('ord-1', 'Erreur', SALES_ACTOR, 'corr-cancel-2')
    ).rejects.toThrow(ConflictException);
  });

  it('retour post-livraison : génère un mouvement compensatoire positif uniquement après contrôle revendable et met à jour returnStatus', async () => {
    const { service, orderState, stockLedger } = createOrderHarness({
      orderStatus: 'delivered',
      snapshotUnitPrice: 10000,
      liveUnitPrice: 10000
    });

    const createdReturn = await service.createReturn(
      'ord-1',
      {
        reason: '1 unité retournée par le client',
        lines: [{ orderLineId: 'ol-1', quantityReturned: 1 }]
      },
      SALES_ACTOR,
      'corr-ret-1'
    );
    // Avant contrôle qualité : aucun mouvement de stock !
    expect(stockLedger.applyMovementTx).not.toHaveBeenCalled();

    await service.processReturn(
      createdReturn.id,
      {
        decision: 'restocked',
        lineDecisions: [
          {
            returnLineId: createdReturn.lines[0]!.id,
            itemCondition: 'resellable' as never,
            restockApproved: true
          }
        ]
      },
      SALES_ACTOR,
      'corr-ret-2'
    );

    expect(stockLedger.applyMovementTx).toHaveBeenCalledTimes(1);
    expect(orderState.status).toBe('delivered');
    expect(orderState.returnStatus).toBe('partial');
  });
});
