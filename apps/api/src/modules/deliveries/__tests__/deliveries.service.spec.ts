import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import { RealtimeEventsService } from '../../../common/realtime/realtime-events.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { NumberingService } from '../../settings/numbering.service';
import type { SettingsService } from '../../settings/settings.service';
import type { StockLedgerService } from '../../stocks/stock-ledger.service';
import { DeliveriesService } from '../deliveries.service';

const COURIER_A: AuthenticatedActor = {
  userId: 'usr-courier-a',
  email: 'courier-a@instance.invalid',
  fullName: 'Livreur A',
  sessionId: 'sess-ca',
  roleCodes: ['courier'],
  permissions: ['deliveries:execute:own', 'finances:declare:own']
};

const COURIER_B: AuthenticatedActor = {
  userId: 'usr-courier-b',
  email: 'courier-b@instance.invalid',
  fullName: 'Livreur B',
  sessionId: 'sess-cb',
  roleCodes: ['courier'],
  permissions: ['deliveries:execute:own', 'finances:declare:own']
};

function createDeliveriesHarness(opts?: {
  courierStatus?: 'active' | 'disabled';
  missionStatus?: 'assigned' | 'in_transit' | 'arrived' | 'delivered' | 'cancelled';
  missionCourierId?: string;
  missionVersion?: number;
  requiredProofTypes?: string[];
}) {
  const missionState = {
    id: 'mis-1',
    missionNumber: 'MIS-2026-000001',
    orderId: 'ord-1',
    status: opts?.missionStatus ?? 'in_transit',
    courierUserId: opts?.missionCourierId ?? COURIER_A.userId,
    deliveryZoneId: null,
    deliveryAddress: 'Zone 1',
    requiredProofTypes: opts?.requiredProofTypes ?? ['photo'],
    version: opts?.missionVersion ?? 1,
    order: {
      id: 'ord-1',
      status: 'in_delivery',
      summaryRevision: 1,
      currencyCode: 'USD',
      currencyExponent: 2
    },
    proofs: [] as Array<Record<string, unknown>>,
    lines: [{ id: 'dml-1', orderLineId: 'ol-1', variantId: 'var-1', plannedQty: 2, deliveredQty: 0, refusedQty: 0 }]
  };

  const transitions = new Map<string, Record<string, unknown>>();
  const conflicts: Array<Record<string, unknown>> = [];
  const payments: Array<Record<string, unknown>> = [];
  const incidents: Array<Record<string, unknown>> = [];

  const tx = {
    deliveryProof: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        missionState.proofs.push(data);
        return data;
      })
    },
    deliveryMission: {
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (typeof data.status === 'string') missionState.status = data.status as typeof missionState.status;
        if (data.version && typeof data.version === 'object' && 'increment' in data.version) {
          missionState.version += 1;
        }
        return missionState;
      })
    },
    deliveryMissionLine: {
      update: vi.fn(async () => ({}))
    },
    missionTransition: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (typeof data.clientOperationUuid === 'string') {
          transitions.set(data.clientOperationUuid, data);
        }
        return data;
      })
    },
    stockReservation: {
      findFirst: vi.fn(async () => ({ id: 'res-1', orderId: 'ord-1', status: 'active' }))
    },
    salesOrder: {
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (typeof data.status === 'string') missionState.order.status = data.status;
        return missionState.order;
      })
    },
    orderTransition: { create: vi.fn(async () => ({})) },
    deliveryIncident: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        incidents.push(data);
        return data;
      })
    },
    paymentMethod: {
      findUnique: vi.fn(async ({ where }: { where: { code: string } }) =>
        where.code === 'cash' ? { code: 'cash', status: 'active' } : null
      )
    },
    payment: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const p = { id: `pay-${payments.length + 1}`, ...data };
        payments.push(p);
        return p;
      })
    }
  };

  const prisma = {
    user: {
      findUnique: vi.fn(async () => ({
        id: COURIER_A.userId,
        status: opts?.courierStatus ?? 'active'
      }))
    },
    deliveryMission: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === 'mis-1' ? missionState : null
      )
    },
    missionTransition: {
      findUnique: vi.fn(async ({ where }: { where: { clientOperationUuid: string } }) =>
        transitions.get(where.clientOperationUuid) ?? null
      )
    },
    deliverySyncConflict: {
      findUnique: vi.fn(async ({ where }: { where: { clientOperationUuid: string } }) =>
        conflicts.find((c) => c.clientOperationUuid === where.clientOperationUuid) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const c = { id: `conf-${conflicts.length + 1}`, ...data };
        conflicts.push(c);
        return c;
      })
    },
    $transaction: vi.fn(async <T>(cb: (client: typeof tx) => Promise<T>) => cb(tx))
  } as unknown as PrismaService;

  const stockLedger = {
    consumeReservationOnDeliveryTx: vi.fn(async () => ({ reservation: { id: 'res-1' }, consumed: true }))
  } as unknown as StockLedgerService;

  const numbering = {
    allocateNextNumber: vi.fn(async () => 'MIS-2026-000001')
  } as unknown as NumberingService;

  const settings = {
    getSettingValue: vi.fn(async (_k: string, fb: unknown) => fb)
  } as unknown as SettingsService;

  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;
  const outbox = { enqueue: vi.fn(async () => undefined) } as unknown as OutboxService;
  const realtime = new RealtimeEventsService();

  const service = new DeliveriesService(
    prisma,
    stockLedger,
    numbering,
    settings,
    audit,
    outbox,
    realtime
  );

  return {
    service,
    missionState,
    stockLedger,
    payments,
    conflicts,
    incidents,
    audit
  };
}

describe('DeliveriesService — QA-WF-04, QA-WF-05, QA-WF-06, QA-WF-07, QA-WF-17 & ADR-0009', () => {
  it('QA-WF-04 & QA-WF-07 : livraison + déstockage atomique + paiement declared, idempotent au rejeu', async () => {
    const { service, stockLedger, payments, missionState } = createDeliveriesHarness({
      requiredProofTypes: ['photo']
    });

    const op = {
      missionId: 'mis-1',
      clientOperationUuid: 'pwa-op-delivered-001',
      expectedVersion: 1,
      toStatus: 'delivered' as const,
      proofs: [{ proofType: 'photo' as const, mediaAssetId: '11111111-1111-4111-8111-111111111111' }],
      declaredPayment: { paymentMethodCode: 'cash', amountMinor: 5000 }
    };

    const first = await service.syncOfflineBatch({ operations: [op] }, COURIER_A, 'corr-1');
    const replay = await service.syncOfflineBatch({ operations: [op] }, COURIER_A, 'corr-2');

    expect(first.results[0]?.outcome).toBe('confirmed');
    expect(replay.results[0]?.outcome).toBe('already_processed');
    expect(missionState.status).toBe('delivered');
    expect(missionState.order.status).toBe('delivered');
    // Une seule consommation de stock et une seule déclaration de paiement (statut declared, JAMAIS verified)
    expect(stockLedger.consumeReservationOnDeliveryTx).toHaveBeenCalledTimes(1);
    expect(payments).toHaveLength(1);
    expect(payments[0]?.status).toBe('declared');
  });

  it('QA-WF-05 : mission réaffectée avant sync PWA renvoie conflict et préserve la saisie locale', async () => {
    const { service, conflicts, stockLedger, missionState } = createDeliveriesHarness({
      missionCourierId: COURIER_B.userId,
      missionVersion: 2
    });

    const res = await service.syncOfflineBatch(
      {
        operations: [
          {
            missionId: 'mis-1',
            clientOperationUuid: 'pwa-op-conflict-001',
            expectedVersion: 1,
            toStatus: 'delivered',
            proofs: [{ proofType: 'photo', mediaAssetId: '11111111-1111-4111-8111-111111111111' }]
          }
        ]
      },
      COURIER_A,
      'corr-conflict'
    );

    expect(res.results[0]?.outcome).toBe('conflict');
    expect(conflicts).toHaveLength(1);
    expect(missionState.status).toBe('in_transit');
    expect(stockLedger.consumeReservationOnDeliveryTx).not.toHaveBeenCalled();
  });

  it('QA-WF-06 : refuse le passage à delivered si une preuve obligatoire manque', async () => {
    const { service, missionState, stockLedger } = createDeliveriesHarness({
      requiredProofTypes: ['photo', 'recipient_code']
    });

    const res = await service.syncOfflineBatch(
      {
        operations: [
          {
            missionId: 'mis-1',
            clientOperationUuid: 'pwa-op-noproof-001',
            expectedVersion: 1,
            toStatus: 'delivered',
            proofs: [{ proofType: 'recipient_code', codeValue: '9942' }]
          }
        ]
      },
      COURIER_A,
      'corr-noproof'
    );

    expect(res.results[0]?.outcome).toBe('rejected');
    expect(res.results[0]?.code).toBe('DELIVERY_PROOF_REQUIRED');
    expect(missionState.status).toBe('in_transit');
    expect(stockLedger.consumeReservationOnDeliveryTx).not.toHaveBeenCalled();
  });

  it('ADR-0009 : un échec de livraison passe la commande en delivery_issue et maintient la réservation stock active', async () => {
    const { service, missionState, incidents, stockLedger } = createDeliveriesHarness();

    const res = await service.syncOfflineBatch(
      {
        operations: [
          {
            missionId: 'mis-1',
            clientOperationUuid: 'pwa-op-failed-001',
            expectedVersion: 1,
            toStatus: 'failed',
            reasonCode: 'customer_absent',
            reason: 'Client absent au rendez-vous'
          }
        ]
      },
      COURIER_A,
      'corr-fail'
    );

    expect(res.results[0]?.outcome).toBe('confirmed');
    expect(missionState.status).toBe('failed');
    expect(missionState.order.status).toBe('delivery_issue');
    expect(incidents).toHaveLength(1);
    expect(stockLedger.consumeReservationOnDeliveryTx).not.toHaveBeenCalled();
  });

  it('QA-WF-17 : refuse la sync PWA d’un livreur révoqué/désactivé (401) et bloque toute mutation', async () => {
    const { service, stockLedger, audit } = createDeliveriesHarness({ courierStatus: 'disabled' });

    await expect(
      service.syncOfflineBatch(
        {
          operations: [
            {
              missionId: 'mis-1',
              clientOperationUuid: 'pwa-op-revoked-001',
              expectedVersion: 1,
              toStatus: 'arrived'
            }
          ]
        },
        COURIER_A,
        'corr-revoked'
      )
    ).rejects.toThrow(UnauthorizedException);

    expect(stockLedger.consumeReservationOnDeliveryTx).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalled();
  });

  it('anti-IDOR : un livreur ne peut pas consulter la mission d’un autre livreur (403)', async () => {
    const { service } = createDeliveriesHarness({ missionCourierId: COURIER_A.userId });
    await expect(service.getMission('mis-1', COURIER_B)).rejects.toThrow(ForbiddenException);
  });
});
