import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import type { StockLedgerService } from '../../stocks/stock-ledger.service';
import { ReportingService } from '../reporting.service';

const DIRECTOR: AuthenticatedActor = {
  userId: 'usr-dir',
  email: 'dir@instance.invalid',
  fullName: 'Dirigeant',
  sessionId: 'sess-d',
  roleCodes: ['director'],
  permissions: [
    'reports:view:all',
    'orders:view:all',
    'stocks:view:all',
    'deliveries:view:all',
    'finances:view:all',
    'ai:view_costs:all'
  ]
};

const SALES_REP: AuthenticatedActor = {
  userId: 'usr-rep',
  email: 'rep@instance.invalid',
  fullName: 'Commercial',
  sessionId: 'sess-r',
  roleCodes: ['sales_rep'],
  permissions: ['orders:view:assigned_only']
};

function createReportingHarness() {
  const prisma = {
    companyProfile: {
      findUnique: vi.fn(async () => ({ currencyCode: 'USD', currencyExponent: 2, currencySymbol: '$' }))
    },
    salesOrder: {
      findMany: vi.fn(async () => [
        { status: 'draft', totalMinor: 9999 },
        { status: 'cancelled', totalMinor: 5000 },
        { status: 'confirmed', totalMinor: 2000 },
        { status: 'delivered', totalMinor: 3000 }
      ])
    },
    contact: { count: vi.fn(async () => 12) },
    stockReservation: { count: vi.fn(async () => 2) },
    deliveryMission: {
      findMany: vi.fn(async () => [{ status: 'delivered' }, { status: 'in_transit' }])
    },
    deliverySyncConflict: { count: vi.fn(async () => 1) },
    payment: {
      findMany: vi.fn(async () => [
        { status: 'declared', amountMinor: 1500 },
        { status: 'verified', amountMinor: 3000 }
      ])
    },
    refund: { findMany: vi.fn(async () => [{ amountMinor: 200 }]) },
    cashDiscrepancy: { findMany: vi.fn(async () => [{ discrepancyAmountMinor: -50 }]) },
    cashRemittance: { count: vi.fn(async () => 1) },
    aiInteraction: {
      findMany: vi.fn(async () => [
        { status: 'completed', estimatedCostMinor: 40 },
        { status: 'cancelled_by_takeover', estimatedCostMinor: 10 }
      ])
    }
  } as unknown as PrismaService;

  const stockLedger = {
    listBalances: vi.fn(async () => [
      { isBelowThreshold: true },
      { isBelowThreshold: false }
    ])
  } as unknown as StockLedgerService;

  return new ReportingService(prisma, stockLedger);
}

describe('ReportingService — US-13.01 (Vérité financière & Cloisonnement RBAC)', () => {
  it('sépare strictement CA confirmé, encaissements déclarés et paiements vérifiés pour le dirigeant', async () => {
    const service = createReportingHarness();
    const report = (await service.getDashboardSummary({}, DIRECTOR)) as Record<string, unknown>;

    const commercial = report.commercial as Record<string, number>;
    const finances = report.finances as Record<string, number>;
    const ai = report.ai as Record<string, number>;

    // Brouillon (9999) et annulé (5000) exclus du CA confirmé : 2000 + 3000 = 5000
    expect(commercial.confirmedRevenueMinor).toBe(5000);
    expect(commercial.confirmedOrdersCount).toBe(2);
    expect(finances.declaredPendingMinor).toBe(1500);
    expect(finances.verifiedCollectedMinor).toBe(3000);
    expect(finances.validatedRefundsMinor).toBe(200);
    expect(ai.totalEstimatedCostMinor).toBe(50);
  });

  it('masque totalement finances globales, stocks et coûts IA au commercial non autorisé', async () => {
    const service = createReportingHarness();
    const report = (await service.getDashboardSummary({}, SALES_REP)) as Record<string, unknown>;

    expect(report.commercial).toBeDefined();
    expect((report.commercial as { scope: string }).scope).toBe('assigned_only');
    expect(report.finances).toBeUndefined();
    expect(report.stocks).toBeUndefined();
    expect(report.ai).toBeUndefined();
  });
});
