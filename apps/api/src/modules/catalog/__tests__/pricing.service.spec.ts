import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../../../common/audit/audit.service';
import type { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../../auth/auth.types';
import { CatalogService } from '../catalog.service';
import {
  PricingService,
  filterPricesForActor,
  selectEffectivePrice
} from '../pricing.service';

const ADMIN_ACTOR: AuthenticatedActor = {
  userId: 'usr-admin',
  email: 'admin@instance.invalid',
  fullName: 'Admin',
  sessionId: 's1',
  roleCodes: ['admin'],
  permissions: ['catalog:manage_prices:all', 'catalog:manage_cost:all', 'catalog:view_cost:all']
};

describe('EP-03 — PricingService & CatalogService (US-03.01 / US-03.02)', () => {
  it('applique la promotion active à l’horodatage UTC et ignore les promotions expirées ou futures', () => {
    const prices = [
      {
        id: 'sale-1',
        priceType: 'sale' as const,
        amountMinor: 10000,
        currencyCode: 'USD',
        currencyExponent: 2,
        validFrom: new Date('2026-01-01T00:00:00Z'),
        validTo: null
      },
      {
        id: 'promo-dec',
        priceType: 'promo' as const,
        amountMinor: 8500,
        currencyCode: 'USD',
        currencyExponent: 2,
        validFrom: new Date('2026-12-20T00:00:00Z'),
        validTo: new Date('2026-12-31T00:00:00Z')
      }
    ];

    const duringPromo = selectEffectivePrice(prices, new Date('2026-12-26T12:00:00Z'));
    expect(duringPromo?.appliedType).toBe('promo');
    expect(duringPromo?.amountMinor).toBe(8500);
    expect(duringPromo?.baseSaleMinor).toBe(10000);

    const beforePromo = selectEffectivePrice(prices, new Date('2026-12-10T12:00:00Z'));
    expect(beforePromo?.appliedType).toBe('sale');
    expect(beforePromo?.amountMinor).toBe(10000);

    const afterPromo = selectEffectivePrice(prices, new Date('2027-01-02T12:00:00Z'));
    expect(afterPromo?.appliedType).toBe('sale');
    expect(afterPromo?.amountMinor).toBe(10000);
  });

  it('rejette deux promotions simultanées qui se chevauchent sur la même variante', async () => {
    const prisma = {
      productVariant: { findUnique: vi.fn(async () => ({ id: 'var-1' })) },
      productPrice: {
        findMany: vi.fn(async () => [
          {
            id: 'promo-1',
            variantId: 'var-1',
            priceType: 'promo',
            amountMinor: 8000,
            validFrom: new Date('2026-12-20T00:00:00Z'),
            validTo: new Date('2026-12-30T00:00:00Z')
          }
        ])
      }
    };
    const pricing = new PricingService(
      prisma as unknown as PrismaService,
      { record: vi.fn() } as unknown as AuditService
    );

    await expect(
      pricing.addVariantPrice(
        'var-1',
        {
          priceType: 'promo' as never,
          amountMinor: 7500,
          currencyCode: 'USD',
          validFrom: '2026-12-25T00:00:00Z',
          validTo: '2027-01-05T00:00:00Z'
        },
        ADMIN_ACTOR,
        'corr-price-1'
      )
    ).rejects.toThrow(ConflictException);
  });

  it('masque strictement les prix de coût (cost) aux rôles non habilités', () => {
    const allPrices = [
      { id: '1', priceType: 'sale' as const, amountMinor: 5000 },
      { id: '2', priceType: 'cost' as const, amountMinor: 3200 }
    ];

    const forSalesRep = filterPricesForActor(allPrices, ['catalog:view:all']);
    expect(forSalesRep.map((p) => p.priceType)).toEqual(['sale']);

    const forAccountant = filterPricesForActor(allPrices, ['catalog:view:all', 'catalog:view_cost:all']);
    expect(forAccountant.map((p) => p.priceType)).toEqual(['sale', 'cost']);
  });

  it('refuse la commande d’un produit ou d’une variante archivé(e)', async () => {
    const prisma = {
      productVariant: {
        findUnique: vi.fn(async () => ({
          id: 'var-arch',
          sku: 'OLD-SKU',
          status: 'active',
          product: { status: 'archived' }
        }))
      }
    };
    const catalog = new CatalogService(
      prisma as unknown as PrismaService,
      { record: vi.fn() } as unknown as AuditService
    );

    await expect(catalog.assertVariantOrderable('var-arch')).rejects.toThrow(BadRequestException);
  });
});
