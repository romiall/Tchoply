import { ForbiddenException, Injectable } from '@nestjs/common';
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

  /**
   * Calcul des marges brutes et résultat net opérationnel (V1 Extended M12_EXPENSES,
   * US-15.01, QA-EXT-05) : un coût manquant produit une marge « inconnue », JAMAIS 0.
   */
  async getMarginsReport(params: DashboardQueryParams, actor: AuthenticatedActor) {
    const perms = new Set(actor.permissions);
    if (!perms.has('catalog:view_cost:all') || (!perms.has('finances:view:all') && !perms.has('reports:view:all'))) {
      throw new ForbiddenException({
        code: 'MARGINS_ACCESS_FORBIDDEN',
        message: 'L’accès aux marges requiert les permissions financières et de lecture des coûts.'
      });
    }

    const now = new Date();
    const fromDate = params.from ? new Date(params.from) : new Date(now.getTime() - 30 * 86400 * 1000);
    const toDate = params.to ? new Date(params.to) : now;

    const [profile, orders, expenses] = await Promise.all([
      this.prisma.companyProfile.findUnique({ where: { singletonKey: 'default' } }),
      this.prisma.salesOrder.findMany({
        where: {
          status: { in: ['confirmed', 'preparing', 'ready', 'in_delivery', 'delivery_issue', 'delivered'] },
          createdAt: { gte: fromDate, lte: toDate }
        },
        include: { lines: true }
      }),
      this.prisma.expense.findMany({
        where: { status: 'validated', expenseDate: { gte: fromDate, lte: toDate } }
      })
    ]);

    const byProductMap = new Map<
      string,
      {
        sku: string;
        productName: string;
        quantitySold: number;
        revenueMinor: number;
        costMinor: number | null;
        grossMarginMinor: number | null;
        marginStatus: 'known' | 'unknown';
      }
    >();

    let totalRevenueMinor = 0;
    let knownRevenueMinor = 0;
    let knownCostMinor = 0;
    let unknownCostLinesCount = 0;

    for (const order of orders) {
      for (const line of order.lines) {
        const qty = Number(line.quantity);
        totalRevenueMinor += line.lineTotalMinor;
        const hasCost = line.unitCostMinorSnapshot !== null && line.unitCostMinorSnapshot !== undefined;
        const lineCost = hasCost ? Math.round(line.unitCostMinorSnapshot! * qty) : null;

        if (hasCost && lineCost !== null) {
          knownRevenueMinor += line.lineTotalMinor;
          knownCostMinor += lineCost;
        } else {
          unknownCostLinesCount += 1;
        }

        const existing = byProductMap.get(line.skuSnapshot);
        if (!existing) {
          byProductMap.set(line.skuSnapshot, {
            sku: line.skuSnapshot,
            productName: line.productNameSnapshot,
            quantitySold: qty,
            revenueMinor: line.lineTotalMinor,
            costMinor: lineCost,
            grossMarginMinor: lineCost !== null ? line.lineTotalMinor - lineCost : null,
            marginStatus: lineCost !== null ? 'known' : 'unknown'
          });
        } else {
          existing.quantitySold += qty;
          existing.revenueMinor += line.lineTotalMinor;
          if (existing.marginStatus === 'unknown' || lineCost === null) {
            existing.marginStatus = 'unknown';
            existing.costMinor = null;
            existing.grossMarginMinor = null;
          } else {
            existing.costMinor = (existing.costMinor ?? 0) + lineCost;
            existing.grossMarginMinor = existing.revenueMinor - existing.costMinor;
          }
        }
      }
    }

    const validatedExpensesMinor = expenses.reduce((sum, e) => sum + e.amountMinor, 0);
    const knownGrossMarginMinor = knownRevenueMinor - knownCostMinor;

    return {
      computedAtUtc: now.toISOString(),
      period: { from: fromDate.toISOString(), to: toDate.toISOString() },
      currencyCode: profile?.currencyCode ?? 'XXX',
      currencyExponent: profile?.currencyExponent ?? 0,
      currencySymbol: profile?.currencySymbol ?? '¤',
      hasUnknownCosts: unknownCostLinesCount > 0,
      unknownCostLinesCount,
      totalRevenueMinor,
      knownRevenueMinor,
      knownCostMinor,
      knownGrossMarginMinor,
      validatedExpensesMinor,
      netOperatingResultMinor: knownGrossMarginMinor - validatedExpensesMinor,
      netOperatingStatus: unknownCostLinesCount > 0 ? 'partial_unknown_costs' : 'complete',
      byProduct: [...byProductMap.values()]
    };
  }
}
