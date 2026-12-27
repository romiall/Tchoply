import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { NumberingService } from '../../settings/numbering.service';
import type { SettingsService } from '../../settings/settings.service';
import { InventoryService } from '../inventory.service';
import { StockLedgerService } from '../stock-ledger.service';

const STOCK_ACTOR: AuthenticatedActor = {
  userId: 'usr-stock-1',
  email: 'stock@instance.invalid',
  fullName: 'Gestionnaire Stock',
  sessionId: 'sess-stock',
  roleCodes: ['stock_manager'],
  permissions: ['stocks:view:all', 'stocks:entry:all', 'stocks:adjust:all', 'stocks:approve:all']
};

const OVERRIDE_ACTOR: AuthenticatedActor = {
  ...STOCK_ACTOR,
  userId: 'usr-admin-1',
  permissions: [...STOCK_ACTOR.permissions, 'stocks:override_backorder:all']
};

/**
 * Simule un verrou transactionnel PostgreSQL (SELECT ... FOR UPDATE) en mémoire
 * avec sérialisation asynchrone des transactions concurrentes sur un même solde.
 */
function createTransactionalStockFake(initialPhysical: number) {
  let txChain: Promise<void> = Promise.resolve();

  const balance = {
    id: 'bal-1',
    variantId: 'var-1',
    locationId: 'loc-1',
    physicalQty: initialPhysical,
    reservedQty: 0,
    version: 1
  };
  const movements: Array<{
    id: string;
    variantId: string;
    locationId: string;
    movementType: string;
    deltaPhysical: number;
    deltaReserved: number;
    idempotencyKey: string | null;
  }> = initialPhysical > 0
    ? [
        {
          id: 'mov-init',
          variantId: 'var-1',
          locationId: 'loc-1',
          movementType: 'initial_entry',
          deltaPhysical: initialPhysical,
          deltaReserved: 0,
          idempotencyKey: 'init-1'
        }
      ]
    : [];

  const reservations = new Map<
    string,
    {
      id: string;
      orderId: string;
      status: 'active' | 'consumed' | 'released';
      isBackorderOverride: boolean;
      lines: Array<{
        id: string;
        orderLineId: string;
        variantId: string;
        locationId: string;
        quantity: number;
        status: 'active' | 'consumed' | 'released';
      }>;
    }
  >();

  const inventories = new Map<
    string,
    {
      id: string;
      locationId: string;
      reference: string;
      status: 'draft' | 'submitted' | 'approved' | 'rejected';
      lines: Array<{
        id: string;
        variantId: string;
        systemQty: number;
        countedQty: number;
        discrepancyQty: number;
        reason: string | null;
      }>;
    }
  >();

  const makeTx = () => ({
    productVariant: {
      findUnique: vi.fn(async () => ({
        id: 'var-1',
        sku: 'SKU-1',
        isIndivisible: true,
        lowStockThreshold: 2
      }))
    },
    stockLocation: {
      findUnique: vi.fn(async () => ({ id: 'loc-1', code: 'MAIN' }))
    },
    stockBalance: {
      upsert: vi.fn(async () => balance),
      findUnique: vi.fn(async () => balance),
      findMany: vi.fn(async () => [balance]),
      update: vi.fn(async ({ data }: { data: { physicalQty: number; reservedQty: number } }) => {
        balance.physicalQty = data.physicalQty;
        balance.reservedQty = data.reservedQty;
        balance.version += 1;
        return balance;
      })
    },
    $queryRaw: vi.fn(async () => {
      // Simule une latence I/O pour prouver l'absence de course sous verrou FOR UPDATE
      await new Promise((r) => setTimeout(r, 15));
      return [
        {
          id: balance.id,
          variant_id: balance.variantId,
          location_id: balance.locationId,
          physical_qty: balance.physicalQty,
          reserved_qty: balance.reservedQty,
          version: balance.version
        }
      ];
    }),
    stockMovement: {
      findUnique: vi.fn(async ({ where }: { where: { idempotencyKey: string } }) =>
        movements.find((m) => m.idempotencyKey === where.idempotencyKey) ?? null
      ),
      findMany: vi.fn(async () => movements),
      create: vi.fn(async ({ data }: { data: {
        variantId: string;
        locationId: string;
        movementType: string;
        deltaPhysical: number;
        deltaReserved: number;
        idempotencyKey: string | null;
      } }) => {
        const mov = { id: `mov-${movements.length + 1}`, ...data };
        movements.push(mov);
        return mov;
      })
    },
    stockReservation: {
      create: vi.fn(async ({ data }: { data: {
        orderId: string;
        isBackorderOverride: boolean;
        lines: { create: Array<{ orderLineId: string; variantId: string; locationId: string; quantity: number; status: 'active' }> };
      } }) => {
        const id = `res-${reservations.size + 1}`;
        const rec = {
          id,
          orderId: data.orderId,
          status: 'active' as const,
          isBackorderOverride: data.isBackorderOverride,
          lines: data.lines.create.map((l, idx) => ({ id: `${id}-l${idx + 1}`, ...l }))
        };
        reservations.set(id, rec);
        return rec;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => reservations.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { status: 'active' | 'consumed' | 'released' } }) => {
        const rec = reservations.get(where.id)!;
        rec.status = data.status;
        return rec;
      })
    },
    reservationLine: {
      updateMany: vi.fn(async ({ where, data }: { where: { reservationId: string }; data: { status: 'consumed' | 'released' } }) => {
        const rec = reservations.get(where.reservationId);
        if (rec) {
          for (const l of rec.lines) l.status = data.status;
        }
        return { count: rec?.lines.length ?? 0 };
      })
    },
    inventoryCount: {
      create: vi.fn(async ({ data }: { data: {
        locationId: string;
        reference: string;
        lines: { create: Array<{ variantId: string; systemQty: number; countedQty: number; discrepancyQty: number; reason: string | null }> };
      } }) => {
        const id = `inv-${inventories.size + 1}`;
        const rec = {
          id,
          locationId: data.locationId,
          reference: data.reference,
          status: 'draft' as const,
          lines: data.lines.create.map((l, idx) => ({ id: `${id}-l${idx + 1}`, ...l }))
        };
        inventories.set(id, rec);
        return rec;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => inventories.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { status: 'draft' | 'submitted' | 'approved' | 'rejected' } }) => {
        const rec = inventories.get(where.id)!;
        rec.status = data.status;
        return rec;
      })
    }
  });

  const txApi = makeTx();
  const prisma = {
    ...txApi,
    $transaction: vi.fn(<T>(cb: (tx: typeof txApi) => Promise<T>): Promise<T> => {
      // File d'attente stricte simulant le verrouillage ligne PostgreSQL FOR UPDATE
      const next = txChain.then(() => cb(txApi));
      txChain = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    })
  };

  return { prisma, balance, movements };
}

describe('EP-04 — StockLedgerService & InventoryService (ADR-0009)', () => {
  it('QA-WF-01 : deux réservations concurrentes sur la dernière unité -> 1 seul succès et 1 refus INSUFFICIENT_STOCK', async () => {
    const { prisma, balance } = createTransactionalStockFake(1);
    const settings = { getSettingValue: vi.fn(async () => false) };
    const ledger = new StockLedgerService(
      prisma as unknown as PrismaService,
      { record: vi.fn(async () => ({})) } as unknown as AuditService,
      { enqueue: vi.fn(async () => ({})) } as unknown as OutboxService,
      settings as unknown as SettingsService
    );

    const [r1, r2] = await Promise.allSettled([
      ledger.reserveForOrder({
        orderId: 'ORD-CONCURRENT-1',
        lines: [{ orderLineId: 'l1', variantId: 'var-1', locationId: 'loc-1', quantity: 1 }],
        actor: STOCK_ACTOR,
        correlationId: 'corr-c1'
      }),
      ledger.reserveForOrder({
        orderId: 'ORD-CONCURRENT-2',
        lines: [{ orderLineId: 'l2', variantId: 'var-1', locationId: 'loc-1', quantity: 1 }],
        actor: STOCK_ACTOR,
        correlationId: 'corr-c2'
      })
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
    expect(balance.physicalQty).toBe(1);
    expect(balance.reservedQty).toBe(1);

    const reconciliation = await ledger.reconcileBalances();
    expect(reconciliation.isConsistent).toBe(true);
  });

  it('QA-WF-03 & QA-WF-04 : libération unique sur annulation et déstockage idempotent à la livraison', async () => {
    const { prisma, balance } = createTransactionalStockFake(5);
    const ledger = new StockLedgerService(
      prisma as unknown as PrismaService,
      { record: vi.fn(async () => ({})) } as unknown as AuditService,
      { enqueue: vi.fn(async () => ({})) } as unknown as OutboxService,
      { getSettingValue: vi.fn(async () => false) } as unknown as SettingsService
    );

    // 1. Réservation puis double annulation -> 1 seule libération, physique inchangé
    const resCancel = await ledger.reserveForOrder({
      orderId: 'ORD-CANCEL',
      lines: [{ orderLineId: 'lc1', variantId: 'var-1', locationId: 'loc-1', quantity: 2 }],
      actor: STOCK_ACTOR,
      correlationId: 'corr-cancel-1'
    });
    expect(balance.reservedQty).toBe(2);

    const rel1 = await ledger.releaseReservation(resCancel.id, STOCK_ACTOR, 'Annulation client', 'corr-cancel-2');
    const rel2 = await ledger.releaseReservation(resCancel.id, STOCK_ACTOR, 'Rejeu annulation', 'corr-cancel-3');
    expect(rel1.released).toBe(true);
    expect(rel2.released).toBe(false);
    expect(balance.physicalQty).toBe(5);
    expect(balance.reservedQty).toBe(0);

    // 2. Réservation puis double consommation livraison -> 1 seul déstockage atomique
    const resDeliver = await ledger.reserveForOrder({
      orderId: 'ORD-DELIVER',
      lines: [{ orderLineId: 'ld1', variantId: 'var-1', locationId: 'loc-1', quantity: 3 }],
      actor: STOCK_ACTOR,
      correlationId: 'corr-del-1'
    });
    const cons1 = await ledger.consumeReservationOnDelivery(resDeliver.id, 'deliv-uuid-1', STOCK_ACTOR, 'corr-del-2');
    const cons2 = await ledger.consumeReservationOnDelivery(resDeliver.id, 'deliv-uuid-1', STOCK_ACTOR, 'corr-del-3');
    expect(cons1.consumed).toBe(true);
    expect(cons2.consumed).toBe(false);
    expect(balance.physicalQty).toBe(2);
    expect(balance.reservedQty).toBe(0);

    const reconciliation = await ledger.reconcileBalances();
    expect(reconciliation.isConsistent).toBe(true);
  });

  it('FR-STK-012 : dérogation hors-stock refusée sans activation instance + permission + motif', async () => {
    const { prisma } = createTransactionalStockFake(0);
    let allowBackorder = false;
    const ledger = new StockLedgerService(
      prisma as unknown as PrismaService,
      { record: vi.fn(async () => ({})) } as unknown as AuditService,
      { enqueue: vi.fn(async () => ({})) } as unknown as OutboxService,
      { getSettingValue: vi.fn(async () => allowBackorder) } as unknown as SettingsService
    );

    // Setting désactivé -> refus
    await expect(
      ledger.reserveForOrder({
        orderId: 'ORD-BO-1',
        lines: [{ orderLineId: 'l1', variantId: 'var-1', locationId: 'loc-1', quantity: 1 }],
        actor: OVERRIDE_ACTOR,
        correlationId: 'corr-bo-1',
        requestBackorderOverride: true,
        overrideReason: 'Réapprovisionnement confirmé demain'
      })
    ).rejects.toThrow(ForbiddenException);

    // Setting activé mais acteur sans permission -> refus
    allowBackorder = true;
    await expect(
      ledger.reserveForOrder({
        orderId: 'ORD-BO-2',
        lines: [{ orderLineId: 'l1', variantId: 'var-1', locationId: 'loc-1', quantity: 1 }],
        actor: STOCK_ACTOR,
        correlationId: 'corr-bo-2',
        requestBackorderOverride: true,
        overrideReason: 'Réapprovisionnement confirmé demain'
      })
    ).rejects.toThrow(ForbiddenException);

    // Setting activé + permission + motif -> succès tracé
    const approved = await ledger.reserveForOrder({
      orderId: 'ORD-BO-3',
      lines: [{ orderLineId: 'l1', variantId: 'var-1', locationId: 'loc-1', quantity: 1 }],
      actor: OVERRIDE_ACTOR,
      correlationId: 'corr-bo-3',
      requestBackorderOverride: true,
      overrideReason: 'Réapprovisionnement fournisseur validé'
    });
    expect(approved.isBackorderOverride).toBe(true);
  });

  it('QA-WF-18 : un inventaire soumis ne modifie pas stock_balance avant approbation autorisée', async () => {
    const { prisma, balance } = createTransactionalStockFake(10);
    const ledger = new StockLedgerService(
      prisma as unknown as PrismaService,
      { record: vi.fn(async () => ({})) } as unknown as AuditService,
      { enqueue: vi.fn(async () => ({})) } as unknown as OutboxService,
      { getSettingValue: vi.fn(async () => false) } as unknown as SettingsService
    );
    const inventory = new InventoryService(
      prisma as unknown as PrismaService,
      ledger,
      { allocateNextNumber: vi.fn(async () => 'INV-2026-00001') } as unknown as NumberingService,
      { record: vi.fn(async () => ({})) } as unknown as AuditService
    );

    const draft = await inventory.createDraft(
      {
        locationId: 'loc-1',
        lines: [{ variantId: 'var-1', countedQty: 7, reason: '3 unités endommagées' }]
      },
      STOCK_ACTOR,
      'corr-inv-1'
    );
    expect(balance.physicalQty).toBe(10);

    await inventory.submit(draft.id, STOCK_ACTOR, 'corr-inv-2');
    // Toujours 10 avant approbation !
    expect(balance.physicalQty).toBe(10);

    await inventory.approve(draft.id, STOCK_ACTOR, 'corr-inv-3');
    // Passe à 7 atomiquement après approbation + réconciliation exacte
    expect(balance.physicalQty).toBe(7);
    const reconciliation = await ledger.reconcileBalances();
    expect(reconciliation.isConsistent).toBe(true);
  });
});
