import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { StockLedgerService } from '../stocks/stock-ledger.service';

export interface DashboardQueryParams {
  from?: string;
  to?: string;
}

/**
 * Module M13 — Tableaux de bord opérationnels et reporting essentiel par rôle (US-13.01).
 * Garantit qu'aucun indicateur financier global n'est exposé sans permission et que
 * CA confirmé, paiements déclarés et paiements vérifiés ne sont jamais confondus.
 */
@Injectable()
export class ReportingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLedger: StockLedgerService
  ) {}

  async getDashboardSummary(params: DashboardQueryParams, actor: AuthenticatedActor) {
    const perms = new Set(actor.permissions);
    const now = new Date();
    const fromDate = params.from ? new Date(params.from) : new Date(now.getTime() - 30 * 86400 * 1000);
    const toDate = params.to ? new Date(params.to) : now;

    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' }
    });

    const result: Record<string, unknown> = {
      computedAtUtc: now.toISOString(),
      period: { from: fromDate.toISOString(), to: toDate.toISOString() },
      currencyCode: profile?.currencyCode ?? 'XXX',
      currencyExponent: profile?.currencyExponent ?? 0,
      currencySymbol: profile?.currencySymbol ?? '¤',
      definitions: {
        confirmedRevenueMinor:
          'Somme des totaux des commandes confirmées (hors brouillons, en attente et annulées) sur la période.',
        declaredPendingMinor:
          'Encaissements déclarés sur le terrain ou en back-office non encore vérifiés financièrement.',
        verifiedCollectedMinor:
          'Paiements explicitement vérifiés par un acteur financier autorisé sur la période.'
      }
    };

    // 1. Indicateurs commerciaux (filtrés selon portée all vs assigned_only)
    if (
      perms.has('reports:view:all') ||
      perms.has('orders:view:all') ||
      perms.has('orders:view:assigned_only')
    ) {
      const globalOrders = perms.has('reports:view:all') || perms.has('orders:view:all');
      const orderWhere = {
        createdAt: { gte: fromDate, lte: toDate },
        ...(globalOrders ? {} : { OR: [{ assignedToId: actor.userId }, { createdById: actor.userId }] })
      };

      const orders = await this.prisma.salesOrder.findMany({
        where: orderWhere,
        select: { status: true, totalMinor: true }
      });

      const confirmedStatuses = new Set([
        'confirmed',
        'preparing',
        'ready',
        'in_delivery',
        'delivery_issue',
        'delivered'
      ]);

      let confirmedOrdersCount = 0;
      let deliveredOrdersCount = 0;
      let cancelledOrdersCount = 0;
      let confirmedRevenueMinor = 0;

      for (const o of orders) {
        if (confirmedStatuses.has(o.status)) {
          confirmedOrdersCount += 1;
          confirmedRevenueMinor += o.totalMinor;
        }
        if (o.status === 'delivered') deliveredOrdersCount += 1;
        if (o.status === 'cancelled') cancelledOrdersCount += 1;
      }

      const contactsCount = await this.prisma.contact.count({
        where: {
          mergedIntoContactId: null,
          ...(globalOrders ? {} : { assignedToId: actor.userId })
        }
      });

      result.commercial = {
        scope: globalOrders ? 'all' : 'assigned_only',
        contactsCount,
        totalOrdersCount: orders.length,
        confirmedOrdersCount,
        deliveredOrdersCount,
        cancelledOrdersCount,
        confirmedRevenueMinor
      };
    }

    // 2. Indicateurs Stocks
    if (perms.has('stocks:view:all') || perms.has('reports:view:all')) {
      const [balances, activeReservationsCount] = await Promise.all([
        this.stockLedger.listBalances({}),
        this.prisma.stockReservation.count({ where: { status: 'active' } })
      ]);

      result.stocks = {
        trackedBalanceLines: balances.length,
        lowStockAlertsCount: balances.filter((b) => b.isBelowThreshold).length,
        activeReservationsCount
      };
    }

    // 3. Indicateurs Livraisons
    if (
      perms.has('deliveries:view:all') ||
      perms.has('deliveries:manage:all') ||
      perms.has('reports:view:all')
    ) {
      const [missions, openSyncConflictsCount] = await Promise.all([
        this.prisma.deliveryMission.findMany({
          where: { createdAt: { gte: fromDate, lte: toDate } },
          select: { status: true }
        }),
        this.prisma.deliverySyncConflict.count({ where: { status: 'open' } })
      ]);

      result.deliveries = {
        totalMissions: missions.length,
        plannedOrAssignedCount: missions.filter(
          (m) => m.status === 'planned' || m.status === 'assigned'
        ).length,
        inTransitCount: missions.filter(
          (m) => m.status === 'in_transit' || m.status === 'arrived'
        ).length,
        deliveredCount: missions.filter((m) => m.status === 'delivered').length,
        failedOrRescheduledCount: missions.filter(
          (m) => m.status === 'failed' || m.status === 'rescheduled'
        ).length,
        openSyncConflictsCount
      };
    }

    // 4. Indicateurs Finances Opérationnelles (strictement protégés — Doc 08 §4.1)
    if (perms.has('finances:view:all') || perms.has('finances:validate:all')) {
      const [payments, refunds, openDiscrepancies, pendingRemittancesCount] = await Promise.all([
        this.prisma.payment.findMany({
          where: { createdAt: { gte: fromDate, lte: toDate } },
          select: { status: true, amountMinor: true }
        }),
        this.prisma.refund.findMany({
          where: { status: 'validated', createdAt: { gte: fromDate, lte: toDate } },
          select: { amountMinor: true }
        }),
        this.prisma.cashDiscrepancy.findMany({
          where: { status: 'open' },
          select: { discrepancyAmountMinor: true }
        }),
        this.prisma.cashRemittance.count({
          where: { status: { in: ['submitted', 'under_review'] } }
        })
      ]);

      result.finances = {
        declaredPendingMinor: payments
          .filter((p) => p.status === 'declared')
          .reduce((sum, p) => sum + p.amountMinor, 0),
        verifiedCollectedMinor: payments
          .filter((p) => p.status === 'verified')
          .reduce((sum, p) => sum + p.amountMinor, 0),
        validatedRefundsMinor: refunds.reduce((sum, r) => sum + r.amountMinor, 0),
        pendingRemittancesCount,
        openDiscrepanciesCount: openDiscrepancies.length,
        openDiscrepanciesNetMinor: openDiscrepancies.reduce(
          (sum, d) => sum + d.discrepancyAmountMinor,
          0
        )
      };
    }

    // 5. Indicateurs Consommation IA (strictement protégés par ai:view_costs:all / ai:manage:all)
    if (perms.has('ai:view_costs:all') || perms.has('ai:manage:all')) {
      const interactions = await this.prisma.aiInteraction.findMany({
        where: { createdAt: { gte: fromDate, lte: toDate } },
        select: { status: true, estimatedCostMinor: true }
      });

      result.ai = {
        totalCalls: interactions.length,
        totalEstimatedCostMinor: interactions.reduce((sum, i) => sum + i.estimatedCostMinor, 0),
        fallbackCount: interactions.filter((i) => i.status === 'fallback').length,
        cancelledByTakeoverCount: interactions.filter((i) => i.status === 'cancelled_by_takeover')
          .length
      };
    }

    return result;
  }
}
