import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import type { CreateAdCampaignSpendDto } from './predictive-analytics.dto';

export interface AdRoiRow {
  sourceCode: string;
  spendMinor: number;
  impressions: number;
  clicks: number;
  ctrPct: number;
  leadsCount: number;
  convertedOrdersCount: number;
  verifiedRevenueMinor: number;
  roas: number | null;
  cacMinor: number | null;
  cplMinor: number | null;
  conversionRatePct: number;
}

export interface StockForecastRow {
  variantId: string;
  sku: string;
  productName: string;
  locationId: string;
  locationName: string;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  outboundWindowQty: number;
  avgDailyVelocity: number;
  daysUntilStockout: number | null;
  riskLevel: 'critical' | 'warning' | 'healthy';
  recommendedReorderQty: number;
}

export interface LeadScoreRow {
  contactId: string;
  fullName: string;
  lifecycleStatus: string;
  score: number;
  tier: 'hot' | 'warm' | 'cold';
  factors: {
    recencyPts: number;
    opportunityPts: number;
    engagementPts: number;
    historyPts: number;
    consentPts: number;
  };
  recommendedAction: string;
}

/**
 * Fonctions mathématiques déterministes pures (auditées et testables unitairement).
 */
export function computeAdRoiRow(input: {
  sourceCode: string;
  spendMinor: number;
  impressions: number;
  clicks: number;
  leadsCount: number;
  convertedOrdersCount: number;
  verifiedRevenueMinor: number;
}): AdRoiRow {
  const ctrPct = input.impressions > 0 ? Number(((input.clicks / input.impressions) * 100).toFixed(2)) : 0;
  const roas = input.spendMinor > 0 ? Number((input.verifiedRevenueMinor / input.spendMinor).toFixed(2)) : null;
  const cacMinor = input.convertedOrdersCount > 0 ? Math.round(input.spendMinor / input.convertedOrdersCount) : null;
  const cplMinor = input.leadsCount > 0 ? Math.round(input.spendMinor / input.leadsCount) : null;
  const conversionRatePct =
    input.leadsCount > 0
      ? Number(((input.convertedOrdersCount / input.leadsCount) * 100).toFixed(2))
      : 0;

  return {
    ...input,
    ctrPct,
    roas,
    cacMinor,
    cplMinor,
    conversionRatePct
  };
}

export function computeStockForecastRow(input: {
  variantId: string;
  sku: string;
  productName: string;
  locationId: string;
  locationName: string;
  physicalQty: number;
  reservedQty: number;
  outboundWindowQty: number;
  windowDays: number;
  targetCoverageDays: number;
}): StockForecastRow {
  const availableQty = Math.max(0, Number((input.physicalQty - input.reservedQty).toFixed(3)));
  const safeWindow = Math.max(1, input.windowDays);
  const avgDailyVelocity = Number((Math.max(0, input.outboundWindowQty) / safeWindow).toFixed(4));
  const daysUntilStockout =
    avgDailyVelocity > 0 ? Math.floor(availableQty / avgDailyVelocity) : null;

  let riskLevel: 'critical' | 'warning' | 'healthy' = 'healthy';
  if (availableQty <= 0 && avgDailyVelocity > 0) {
    riskLevel = 'critical';
  } else if (daysUntilStockout !== null && daysUntilStockout <= 7) {
    riskLevel = 'critical';
  } else if (daysUntilStockout !== null && daysUntilStockout <= 14) {
    riskLevel = 'warning';
  }

  const targetQty = avgDailyVelocity * Math.max(1, input.targetCoverageDays);
  const recommendedReorderQty =
    targetQty > availableQty ? Math.ceil(targetQty - availableQty) : 0;

  return {
    variantId: input.variantId,
    sku: input.sku,
    productName: input.productName,
    locationId: input.locationId,
    locationName: input.locationName,
    physicalQty: input.physicalQty,
    reservedQty: input.reservedQty,
    availableQty,
    outboundWindowQty: Number(Math.max(0, input.outboundWindowQty).toFixed(3)),
    avgDailyVelocity,
    daysUntilStockout,
    riskLevel,
    recommendedReorderQty
  };
}

export function computeDeterministicLeadScore(input: {
  contactId: string;
  fullName: string;
  lifecycleStatus: string;
  daysSinceLastUpdate: number;
  openOpportunitiesCount: number;
  openOpportunitiesValueMinor: number;
  interactionsCount: number;
  ordersCount: number;
  consentStatus: 'opted_in' | 'opted_out' | 'unknown';
}): LeadScoreRow {
  let recencyPts = 2;
  if (input.daysSinceLastUpdate <= 1) recencyPts = 30;
  else if (input.daysSinceLastUpdate <= 3) recencyPts = 24;
  else if (input.daysSinceLastUpdate <= 7) recencyPts = 16;
  else if (input.daysSinceLastUpdate <= 14) recencyPts = 8;

  const opportunityPts =
    input.openOpportunitiesCount > 0
      ? Math.min(25, 15 + (input.openOpportunitiesValueMinor > 0 ? 10 : 0))
      : 0;

  const engagementPts = Math.min(20, input.interactionsCount * 4);
  const historyPts = Math.min(15, input.ordersCount * 5);
  const consentPts =
    input.consentStatus === 'opted_in' ? 10 : input.consentStatus === 'opted_out' ? -25 : 5;

  const rawScore = recencyPts + opportunityPts + engagementPts + historyPts + consentPts;
  const score = Math.max(0, Math.min(100, rawScore));

  const tier: 'hot' | 'warm' | 'cold' = score >= 70 ? 'hot' : score >= 40 ? 'warm' : 'cold';
  let recommendedAction = 'Qualification douce à planifier';
  if (input.consentStatus === 'opted_out') {
    recommendedAction = 'Ne pas relancer (opt-out actif)';
  } else if (tier === 'hot') {
    recommendedAction = 'Relance commerciale prioritaire sous 24h';
  } else if (tier === 'warm') {
    recommendedAction = 'Envoyer offre ciblée ou devis';
  }

  return {
    contactId: input.contactId,
    fullName: input.fullName,
    lifecycleStatus: input.lifecycleStatus,
    score,
    tier,
    factors: {
      recencyPts,
      opportunityPts,
      engagementPts,
      historyPts,
      consentPts
    },
    recommendedAction
  };
}

/**
 * Module Phase 2 M13_PREDICTIVE_ANALYTICS — ROI Publicitaire (ROAS/CAC),
 * Prévisions de rupture stock et Scoring déterministe des prospects (ADR-0013).
 */
@Injectable()
export class PredictiveAnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M13_PREDICTIVE_ANALYTICS' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Analytique prédictive & ROI publicitaire (M13_PREDICTIVE_ANALYTICS) n’est pas activé sur cette instance.'
      });
    }
  }

  async listAdSpends() {
    await this.assertModuleEnabled();
    return this.prisma.adCampaignSpend.findMany({
      orderBy: { periodStart: 'desc' },
      take: 100
    });
  }

  async createAdSpend(
    dto: CreateAdCampaignSpendDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const start = new Date(dto.periodStart);
    const end = new Date(dto.periodEnd);
    if (end.getTime() < start.getTime()) {
      throw new BadRequestException({
        code: 'AD_SPEND_PERIOD_INVALID',
        message: 'La date de fin de campagne doit être postérieure ou égale à la date de début.'
      });
    }

    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' }
    });

    const created = await this.prisma.adCampaignSpend.create({
      data: {
        sourceCode: dto.sourceCode.trim().toLowerCase(),
        externalCampaignId: dto.externalCampaignId.trim(),
        campaignName: dto.campaignName.trim(),
        periodStart: start,
        periodEnd: end,
        spendMinor: dto.spendMinor,
        currencyCode: (dto.currencyCode ?? profile?.currencyCode ?? 'XXX').toUpperCase(),
        impressions: dto.impressions ?? 0,
        clicks: dto.clicks ?? 0,
        notes: dto.notes?.trim() ?? null,
        createdById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'predictive.ad_spend_recorded',
      entityType: 'ad_campaign_spend',
      entityId: created.id,
      afterState: {
        sourceCode: created.sourceCode,
        spendMinor: created.spendMinor,
        currencyCode: created.currencyCode
      },
      correlationId
    });

    return created;
  }

  /**
   * Calcule l'attribution ROAS / CAC / CPL en croisant dépenses publicitaires,
   * événements d'acquisition contacts (`contact_source_event`), commandes et paiements `verified`.
   */
  async getAdRoiSummary(windowDays = 30) {
    await this.assertModuleEnabled();
    const safeDays = Math.min(365, Math.max(1, Math.floor(windowDays)));
    const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

    const [spends, sourceEvents] = await Promise.all([
      this.prisma.adCampaignSpend.findMany({
        where: { periodEnd: { gte: since } }
      }),
      this.prisma.contactSourceEvent.findMany({
        where: { createdAt: { gte: since } },
        include: {
          acquisitionSource: { select: { code: true } },
          contact: {
            select: {
              id: true,
              orders: {
                where: { status: { not: 'cancelled' }, createdAt: { gte: since } },
                select: {
                  id: true,
                  payments: {
                    where: { status: 'verified' },
                    select: { amountMinor: true }
                  }
                }
              }
            }
          }
        }
      })
    ]);

    const aggBySource = new Map<
      string,
      {
        spendMinor: number;
        impressions: number;
        clicks: number;
        contactIds: Set<string>;
        orderIds: Set<string>;
        verifiedRevenueMinor: number;
      }
    >();

    const ensureBucket = (sourceCode: string) => {
      const key = sourceCode.trim().toLowerCase();
      let bucket = aggBySource.get(key);
      if (!bucket) {
        bucket = {
          spendMinor: 0,
          impressions: 0,
          clicks: 0,
          contactIds: new Set(),
          orderIds: new Set(),
          verifiedRevenueMinor: 0
        };
        aggBySource.set(key, bucket);
      }
      return bucket;
    };

    for (const s of spends) {
      const b = ensureBucket(s.sourceCode);
      b.spendMinor += s.spendMinor;
      b.impressions += s.impressions;
      b.clicks += s.clicks;
    }

    for (const ev of sourceEvents) {
      const b = ensureBucket(ev.acquisitionSource.code);
      if (!b.contactIds.has(ev.contact.id)) {
        b.contactIds.add(ev.contact.id);
        for (const ord of ev.contact.orders) {
          if (!b.orderIds.has(ord.id)) {
            b.orderIds.add(ord.id);
            for (const pay of ord.payments) {
              b.verifiedRevenueMinor += pay.amountMinor;
            }
          }
        }
      }
    }

    const bySource: AdRoiRow[] = Array.from(aggBySource.entries())
      .map(([sourceCode, b]) =>
        computeAdRoiRow({
          sourceCode,
          spendMinor: b.spendMinor,
          impressions: b.impressions,
          clicks: b.clicks,
          leadsCount: b.contactIds.size,
          convertedOrdersCount: b.orderIds.size,
          verifiedRevenueMinor: b.verifiedRevenueMinor
        })
      )
      .sort((a, b) => b.verifiedRevenueMinor - a.verifiedRevenueMinor);

    const totals = computeAdRoiRow({
      sourceCode: 'TOTAL',
      spendMinor: bySource.reduce((acc, r) => acc + r.spendMinor, 0),
      impressions: bySource.reduce((acc, r) => acc + r.impressions, 0),
      clicks: bySource.reduce((acc, r) => acc + r.clicks, 0),
      leadsCount: bySource.reduce((acc, r) => acc + r.leadsCount, 0),
      convertedOrdersCount: bySource.reduce((acc, r) => acc + r.convertedOrdersCount, 0),
      verifiedRevenueMinor: bySource.reduce((acc, r) => acc + r.verifiedRevenueMinor, 0)
    });

    return { windowDays: safeDays, totals, bySource };
  }

  /**
   * Prévision de rupture stock et suggestion de réapprovisionnement basée sur la vélocité
   * réelle de sortie du grand livre (`stock_movement`).
   */
  async getStockForecasts(windowDays = 30, targetCoverageDays = 30) {
    await this.assertModuleEnabled();
    const safeWindow = Math.min(180, Math.max(7, Math.floor(windowDays)));
    const safeCoverage = Math.min(180, Math.max(7, Math.floor(targetCoverageDays)));
    const since = new Date(Date.now() - safeWindow * 24 * 60 * 60 * 1000);

    const [balances, outboundMovements] = await Promise.all([
      this.prisma.stockBalance.findMany({
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              product: { select: { name: true } }
            }
          },
          location: { select: { id: true, label: true } }
        },
        take: 300
      }),
      this.prisma.stockMovement.findMany({
        where: {
          createdAt: { gte: since },
          movementType: { in: ['delivery_out', 'exit'] }
        },
        select: {
          variantId: true,
          locationId: true,
          deltaPhysical: true
        }
      })
    ]);

    const outboundMap = new Map<string, number>();
    for (const mv of outboundMovements) {
      const key = `${mv.variantId}::${mv.locationId}`;
      const qtyOut = Math.abs(Number(mv.deltaPhysical));
      outboundMap.set(key, (outboundMap.get(key) ?? 0) + qtyOut);
    }

    const items = balances
      .map((bal) => {
        const key = `${bal.variantId}::${bal.locationId}`;
        return computeStockForecastRow({
          variantId: bal.variantId,
          sku: bal.variant.sku,
          productName: bal.variant.product.name,
          locationId: bal.locationId,
          locationName: bal.location.label,
          physicalQty: Number(bal.physicalQty),
          reservedQty: Number(bal.reservedQty),
          outboundWindowQty: outboundMap.get(key) ?? 0,
          windowDays: safeWindow,
          targetCoverageDays: safeCoverage
        });
      })
      .sort((a, b) => {
        const rank = { critical: 0, warning: 1, healthy: 2 };
        if (rank[a.riskLevel] !== rank[b.riskLevel]) {
          return rank[a.riskLevel] - rank[b.riskLevel];
        }
        return (a.daysUntilStockout ?? 99999) - (b.daysUntilStockout ?? 99999);
      });

    return {
      windowDays: safeWindow,
      targetCoverageDays: safeCoverage,
      criticalCount: items.filter((i) => i.riskLevel === 'critical').length,
      warningCount: items.filter((i) => i.riskLevel === 'warning').length,
      items
    };
  }

  /**
   * Scoring déterministe et explicable (0–100) des prospects actifs pour priorisation commerciale.
   */
  async getLeadScores(limit = 50) {
    await this.assertModuleEnabled();
    const safeLimit = Math.min(200, Math.max(1, Math.floor(limit)));

    const contacts = await this.prisma.contact.findMany({
      where: { mergedIntoContactId: null },
      include: {
        opportunities: { where: { status: 'open' }, select: { estimatedValueMinor: true } },
        sourceEvents: { select: { id: true } },
        notes: { select: { id: true } },
        followUps: { select: { id: true } },
        orders: { where: { status: { not: 'cancelled' } }, select: { id: true } },
        consents: { select: { status: true } }
      },
      orderBy: { updatedAt: 'desc' },
      take: safeLimit
    });

    const nowMs = Date.now();
    const scored = contacts
      .map((c) => {
        const daysSinceLastUpdate = Math.max(
          0,
          (nowMs - c.updatedAt.getTime()) / (24 * 60 * 60 * 1000)
        );
        const hasOptOut = c.consents.some((cs) => cs.status === 'opt_out');
        const hasOptIn = c.consents.some((cs) => cs.status === 'opt_in');
        const consentStatus: 'opted_in' | 'opted_out' | 'unknown' = hasOptOut
          ? 'opted_out'
          : hasOptIn
            ? 'opted_in'
            : 'unknown';

        return computeDeterministicLeadScore({
          contactId: c.id,
          fullName: c.fullName,
          lifecycleStatus: c.lifecycleStatus,
          daysSinceLastUpdate,
          openOpportunitiesCount: c.opportunities.length,
          openOpportunitiesValueMinor: c.opportunities.reduce(
            (sum, o) => sum + o.estimatedValueMinor,
            0
          ),
          interactionsCount: c.sourceEvents.length + c.notes.length + c.followUps.length,
          ordersCount: c.orders.length,
          consentStatus
        });
      })
      .sort((a, b) => b.score - a.score);

    return {
      totalEvaluated: scored.length,
      hotCount: scored.filter((s) => s.tier === 'hot').length,
      warmCount: scored.filter((s) => s.tier === 'warm').length,
      coldCount: scored.filter((s) => s.tier === 'cold').length,
      items: scored
    };
  }
}
