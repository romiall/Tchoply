import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { ProductPrice, ProductPriceType } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import type { CreateVariantPriceDto } from './catalog.dto';

export interface PriceInterval {
  id: string;
  priceType: ProductPriceType;
  amountMinor: number;
  currencyCode: string;
  currencyExponent: number;
  validFrom: Date;
  validTo: Date | null;
}

export interface EffectivePriceResult {
  appliedType: 'promo' | 'sale';
  amountMinor: number;
  baseSaleMinor: number | null;
  currencyCode: string;
  currencyExponent: number;
  priceId: string;
  validFrom: string;
  validTo: string | null;
}

export function intervalsOverlap(
  aStart: Date,
  aEnd: Date | null,
  bStart: Date,
  bEnd: Date | null
): boolean {
  const aEndMs = aEnd ? aEnd.getTime() : Number.POSITIVE_INFINITY;
  const bEndMs = bEnd ? bEnd.getTime() : Number.POSITIVE_INFINITY;
  return aStart.getTime() < bEndMs && bStart.getTime() < aEndMs;
}

export function isPriceActiveAt(price: PriceInterval, atUtc: Date): boolean {
  const atMs = atUtc.getTime();
  if (price.validFrom.getTime() > atMs) return false;
  if (price.validTo && price.validTo.getTime() <= atMs) return false;
  return true;
}

/**
 * Résolution tarifaire pure côté serveur (FR-CAT-003, FR-CAT-007, Workflows §10.2) :
 * priorité au prix promotionnel actif valide à l'horodatage UTC, sinon prix de vente actif.
 */
export function selectEffectivePrice(
  prices: ReadonlyArray<PriceInterval>,
  atUtc: Date = new Date()
): EffectivePriceResult | null {
  const activePromo = prices.find(
    (p) => p.priceType === 'promo' && isPriceActiveAt(p, atUtc)
  );
  const activeSale = prices.find(
    (p) => p.priceType === 'sale' && isPriceActiveAt(p, atUtc)
  );

  const chosen = activePromo ?? activeSale;
  if (!chosen) return null;

  return {
    appliedType: chosen.priceType === 'promo' ? 'promo' : 'sale',
    amountMinor: chosen.amountMinor,
    baseSaleMinor: activeSale ? activeSale.amountMinor : null,
    currencyCode: chosen.currencyCode,
    currencyExponent: chosen.currencyExponent,
    priceId: chosen.id,
    validFrom: chosen.validFrom.toISOString(),
    validTo: chosen.validTo?.toISOString() ?? null
  };
}

/**
 * Cloisonnement strict des coûts (US-03.02, Doc 08 §4.1) :
 * aucun rôle sans `catalog:view_cost:all` ne reçoit jamais un enregistrement `cost`.
 */
export function filterPricesForActor<T extends Pick<ProductPrice, 'priceType'>>(
  prices: ReadonlyArray<T>,
  actorPermissions: ReadonlyArray<string>
): T[] {
  const canViewCost = actorPermissions.includes('catalog:view_cost:all');
  if (canViewCost) return [...prices];
  return prices.filter((p) => p.priceType !== 'cost');
}

@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async addVariantPrice(
    variantId: string,
    dto: CreateVariantPriceDto,
    actor: AuthenticatedActor,
    correlationId: string
  ): Promise<ProductPrice> {
    if (dto.priceType === 'cost' && !actor.permissions.includes('catalog:manage_cost:all')) {
      throw new ForbiddenException({
        code: 'COST_PRICE_FORBIDDEN',
        message: 'Permission spécifique requise pour définir un prix de coût.'
      });
    }
    if (dto.priceType !== 'cost' && !actor.permissions.includes('catalog:manage_prices:all')) {
      throw new ForbiddenException({
        code: 'SALE_PRICE_FORBIDDEN',
        message: 'Permission requise pour définir un prix de vente ou une promotion.'
      });
    }

    const variant = await this.prisma.productVariant.findUnique({ where: { id: variantId } });
    if (!variant) {
      throw new NotFoundException({
        code: 'PRODUCT_VARIANT_NOT_FOUND',
        message: 'Variante produit introuvable.'
      });
    }

    const validFrom = dto.validFrom ? new Date(dto.validFrom) : new Date();
    const validTo = dto.validTo ? new Date(dto.validTo) : null;

    if (validTo && validTo <= validFrom) {
      throw new BadRequestException({
        code: 'PRICE_VALIDITY_RANGE_INVALID',
        message: 'La date de fin de validité doit être strictement postérieure à la date de début.'
      });
    }

    const existingSameType = await this.prisma.productPrice.findMany({
      where: { variantId, priceType: dto.priceType }
    });

    const overlapping = existingSameType.find((existing) =>
      intervalsOverlap(existing.validFrom, existing.validTo, validFrom, validTo)
    );
    if (overlapping) {
      throw new ConflictException({
        code: 'PRICE_PERIOD_OVERLAP',
        message: `Un tarif de type ${dto.priceType} existe déjà sur une période qui se chevauche.`
      });
    }

    const created = await this.prisma.productPrice.create({
      data: {
        variantId,
        priceType: dto.priceType,
        amountMinor: dto.amountMinor,
        currencyCode: dto.currencyCode,
        currencyExponent: dto.currencyExponent ?? 0,
        validFrom,
        validTo,
        createdById: actor.userId
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'catalog.price_created',
      entityType: 'product_price',
      entityId: created.id,
      afterState: {
        variantId,
        priceType: created.priceType,
        amountMinor: created.amountMinor,
        currencyCode: created.currencyCode,
        validFrom: created.validFrom.toISOString(),
        validTo: created.validTo?.toISOString() ?? null
      },
      correlationId
    });

    return created;
  }

  async resolveEffectivePrice(variantId: string, atUtc: Date = new Date()): Promise<EffectivePriceResult> {
    const prices = await this.prisma.productPrice.findMany({
      where: { variantId, priceType: { in: ['sale', 'promo'] } }
    });

    const resolved = selectEffectivePrice(prices, atUtc);
    if (!resolved) {
      throw new NotFoundException({
        code: 'ACTIVE_PRICE_NOT_FOUND',
        message: 'Aucun tarif actif trouvé pour cette variante.'
      });
    }
    return resolved;
  }
}
