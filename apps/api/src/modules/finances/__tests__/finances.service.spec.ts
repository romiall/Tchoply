import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { OutboxService } from '../../../common/outbox/outbox.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { NumberingService } from '../../settings/numbering.service';
import type { SettingsService } from '../../settings/settings.service';
import { FinancesService } from '../finances.service';

const COURIER: AuthenticatedActor = {
  userId: 'usr-courier-1',
  email: 'courier@instance.invalid',
  fullName: 'Livreur',
  sessionId: 'sess-c',
  roleCodes: ['courier'],
  permissions: ['finances:declare:own']
};

const ACCOUNTANT: AuthenticatedActor = {
  userId: 'usr-accountant-1',
  email: 'accountant@instance.invalid',
  fullName: 'Comptable',
  sessionId: 'sess-a',
  roleCodes: ['accountant'],
  permissions: ['finances:view:all', 'finances:validate:all']
};

function createFinancesHarness(opts?: {
  alreadyRemitted?: boolean;
  enforceSeparation?: boolean;
}) {
  const paymentState = {
    id: 'pay-1',
    orderId: 'ord-1',
    amountMinor: 100,
    currencyCode: 'USD',
    currencyExponent: 2,
    status: 'declared' as 'declared' | 'verified' | 'rejected' | 'compensated',
    declaredById: COURIER.userId,
    remittanceLines: opts?.alreadyRemitted
      ? [{ allocatedAmountMinor: 100, remittance: { id: 'rem-old', remittanceNumber: 'REM-2026-000001', status: 'validated' } }]
      : []
  };

  const remittanceState = {
    id: 'rem-1',
    remittanceNumber: 'REM-2026-000002',
    courierUserId: COURIER.userId,
    currencyCode: 'USD',
    expectedAmountMinor: 100,
    declaredAmountMinor: 100,
    verifiedAmountMinor: null as number | null,
    status: 'submitted' as string,
    lines: [{ paymentId: 'pay-1', allocatedAmountMinor: 100, payment: paymentState }]
  };

  const discrepancies: Array<Record<string, unknown>> = [];

  const tx = {
    salesOrder: {
      findUnique: vi.fn(async () => ({
        id: 'ord-1',
        orderNumber: 'ORD-2026-000001',
        status: 'delivered',
        totalMinor: 100,
        currencyCode: 'USD',
        currencyExponent: 2,
        payments: [paymentState],
        refunds: []
      }))
    },
    paymentMethod: {
      findUnique: vi.fn(async () => ({ code: 'cash', status: 'active' }))
    },
    payment: {
      findMany: vi.fn(async () => [paymentState]),
      findUnique: vi.fn(async () => paymentState),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'pay-new', ...data })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (typeof data.status === 'string') paymentState.status = data.status as typeof paymentState.status;
        return paymentState;
      })
    },
    paymentTransition: { create: vi.fn(async () => ({})) },
    cashRemittance: {
      findUnique: vi.fn(async () => remittanceState),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'rem-new', ...data })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(remittanceState, data);
        return remittanceState;
      })
    },
    cashDiscrepancy: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const d = { id: `disc-${discrepancies.length + 1}`, ...data };
        discrepancies.push(d);
        return d;
      })
    }
  };

  const prisma = {
    salesOrder: tx.salesOrder,
    payment: tx.payment,
    cashRemittance: tx.cashRemittance,
    $transaction: vi.fn(async <T>(cb: (client: typeof tx) => Promise<T>) => cb(tx))
  } as unknown as PrismaService;

  const numbering = {
    allocateNextNumber: vi.fn(async () => 'REM-2026-000003')
  } as unknown as NumberingService;

  const settings = {
    getSettingValue: vi.fn(async () => opts?.enforceSeparation ?? true)
  } as unknown as SettingsService;

  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService;
  const outbox = { enqueue: vi.fn(async () => undefined) } as unknown as OutboxService;

  const service = new FinancesService(prisma, numbering, settings, audit, outbox);
  return { service, paymentState, remittanceState, discrepancies };
}

describe('FinancesService — QA-WF-07, QA-WF-08, QA-WF-09 & Séparation des tâches', () => {
  it('QA-WF-07 : un encaissement déclaré ne réduit pas le restant dû tant qu’il n’est pas vérifié', async () => {
    const { service, paymentState } = createFinancesHarness();

    const beforeVerify = await service.getOrderFinancialSummary('ord-1');
    expect(beforeVerify.declaredPendingMinor).toBe(100);
    expect(beforeVerify.verifiedPaidMinor).toBe(0);
    expect(beforeVerify.remainingDueMinor).toBe(100);

    await service.reviewPayment('pay-1', { decision: 'verify' }, ACCOUNTANT, 'corr-ver');
    expect(paymentState.status).toBe('verified');

    const afterVerify = await service.getOrderFinancialSummary('ord-1');
    expect(afterVerify.declaredPendingMinor).toBe(0);
    expect(afterVerify.verifiedPaidMinor).toBe(100);
    expect(afterVerify.remainingDueMinor).toBe(0);
  });

  it('QA-WF-08 : refuse d’inclure dans une seconde remise un paiement déjà rapproché (409)', async () => {
    const { service } = createFinancesHarness({ alreadyRemitted: true });

    await expect(
      service.submitRemittance(
        { paymentIds: ['pay-1'], declaredAmountMinor: 100 },
        COURIER,
        'corr-double-remit'
      )
    ).rejects.toThrow(ConflictException);
  });

  it('US-12.02 : bloque la validation de sa propre remise lorsque la séparation des tâches est active (403)', async () => {
    const { service } = createFinancesHarness({ enforceSeparation: true });

    await expect(
      service.validateRemittance('rem-1', { observedAmountMinor: 100 }, COURIER, 'corr-self')
    ).rejects.toThrow(ForbiddenException);
  });

  it('QA-WF-09 : un écart crée cash_discrepancy et laisse le montant client initial strictement intact', async () => {
    const { service, paymentState, remittanceState, discrepancies } = createFinancesHarness();

    const result = await service.validateRemittance(
      'rem-1',
      { observedAmountMinor: 95, reason: 'Manque 5 en caisse' },
      ACCOUNTANT,
      'corr-disc'
    );

    expect(result.remittance.status).toBe('validated_with_discrepancy');
    expect(remittanceState.verifiedAmountMinor).toBe(95);
    expect(discrepancies).toHaveLength(1);
    expect(discrepancies[0]?.discrepancyAmountMinor).toBe(-5);
    expect(discrepancies[0]?.status).toBe('open');
    // Le paiement client reste intact à 100 !
    expect(paymentState.amountMinor).toBe(100);
  });
});
