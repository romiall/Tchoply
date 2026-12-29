import { describe, expect, it } from 'vitest';
import {
  computeAdRoiRow,
  computeDeterministicLeadScore,
  computeStockForecastRow
} from '../predictive-analytics.service';

describe('PredictiveAnalytics deterministic calculations (M13_PREDICTIVE_ANALYTICS)', () => {
  it('calcule exactement ROAS, CAC, CPL, CTR et taux de conversion', () => {
    const row = computeAdRoiRow({
      sourceCode: 'meta_ads',
      spendMinor: 100000,
      impressions: 20000,
      clicks: 500,
      leadsCount: 50,
      convertedOrdersCount: 10,
      verifiedRevenueMinor: 450000
    });

    expect(row.ctrPct).toBe(2.5);
    expect(row.roas).toBe(4.5);
    expect(row.cacMinor).toBe(10000);
    expect(row.cplMinor).toBe(2000);
    expect(row.conversionRatePct).toBe(20);
  });

  it('prévoit correctement les jours avant rupture et la quantité de réapprovisionnement', () => {
    const critical = computeStockForecastRow({
      variantId: 'var-1',
      sku: 'SKU-01',
      productName: 'Produit A',
      locationId: 'loc-1',
      locationName: 'Entrepôt Central',
      physicalQty: 25,
      reservedQty: 10, // available = 15
      outboundWindowQty: 90, // 3/jour sur 30j
      windowDays: 30,
      targetCoverageDays: 30 // besoin = 90 -> reorder = 75
    });

    expect(critical.availableQty).toBe(15);
    expect(critical.avgDailyVelocity).toBe(3);
    expect(critical.daysUntilStockout).toBe(5);
    expect(critical.riskLevel).toBe('critical');
    expect(critical.recommendedReorderQty).toBe(75);

    const healthy = computeStockForecastRow({
      variantId: 'var-2',
      sku: 'SKU-02',
      productName: 'Produit B',
      locationId: 'loc-1',
      locationName: 'Entrepôt Central',
      physicalQty: 200,
      reservedQty: 0,
      outboundWindowQty: 30, // 1/jour
      windowDays: 30,
      targetCoverageDays: 30
    });
    expect(healthy.daysUntilStockout).toBe(200);
    expect(healthy.riskLevel).toBe('healthy');
    expect(healthy.recommendedReorderQty).toBe(0);
  });

  it('score déterministement les prospects entre 0 et 100 et pénalise l’opt-out', () => {
    const hot = computeDeterministicLeadScore({
      contactId: 'c-1',
      fullName: 'Prospect Chaud',
      lifecycleStatus: 'qualified',
      daysSinceLastUpdate: 0.5,
      openOpportunitiesCount: 1,
      openOpportunitiesValueMinor: 50000,
      interactionsCount: 5,
      ordersCount: 2,
      consentStatus: 'opted_in'
    });
    expect(hot.score).toBe(95);
    expect(hot.tier).toBe('hot');

    const optedOut = computeDeterministicLeadScore({
      contactId: 'c-2',
      fullName: 'Contact OptOut',
      lifecycleStatus: 'prospect',
      daysSinceLastUpdate: 20,
      openOpportunitiesCount: 0,
      openOpportunitiesValueMinor: 0,
      interactionsCount: 1,
      ordersCount: 0,
      consentStatus: 'opted_out'
    });
    expect(optedOut.score).toBe(0);
    expect(optedOut.tier).toBe('cold');
    expect(optedOut.recommendedAction).toContain('opt-out');
  });
});
