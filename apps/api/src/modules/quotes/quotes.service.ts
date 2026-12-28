import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { QuoteStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { selectEffectivePrice } from '../catalog/pricing.service';
import { OrdersService } from '../orders/orders.service';
import { NumberingService } from '../settings/numbering.service';
import { assertValidQuantityForUnit } from '../stocks/stock-ledger.service';
import type { ConvertQuoteToOrderDto, CreateQuoteDto } from './quotes.dto';

/**
 * Module V1 Extended M06_QUOTES — Cycle formel de Devis numérotés (US-14.04, QA-EXT-04).
 * Un devis expiré ne peut jamais être converti en commande sans revalidation explicite
 * aux tarifs et stocks courants du catalogue.
 */
@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly orders: OrdersService,
    private readonly audit: AuditService
  ) {}

  private assertScope(quote: { assignedToId: string | null; createdById: string }, actor: AuthenticatedActor) {
    if (actor.permissions.includes('orders:view:all')) return;
    if (quote.assignedToId !== actor.userId && quote.createdById !== actor.userId) {
      throw new ForbiddenException({
        code: 'QUOTE_SCOPE_FORBIDDEN',
        message: 'Vous ne pouvez consulter que les devis de votre périmètre.'
      });
    }
  }

  async listQuotes(params: { status?: QuoteStatus }, actor: AuthenticatedActor) {
    const globalScope = actor.permissions.includes('orders:view:all');
    const quotes = await this.prisma.quote.findMany({
      where: {
        ...(globalScope ? {} : { OR: [{ assignedToId: actor.userId }, { createdById: actor.userId }] }),
        ...(params.status ? { status: params.status } : {})
      },
      include: {
        contact: { select: { id: true, fullName: true } },
        lines: { orderBy: { sortOrder: 'asc' } }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    const now = new Date();
    return quotes.map((q) => ({
      ...q,
      isExpired: q.validUntil < now && q.status !== 'converted' && q.status !== 'cancelled',
      lines: q.lines.map((l) => ({ ...l, quantity: Number(l.quantity) }))
    }));
  }

  async createQuote(dto: CreateQuoteDto, actor: AuthenticatedActor, correlationId: string) {
    const validUntil = new Date(dto.validUntil);
    const now = new Date();
    if (validUntil <= now) {
      throw new BadRequestException({
        code: 'QUOTE_VALIDITY_IN_PAST',
        message: 'La date de validité du devis doit être ultérieure à maintenant.'
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const contact = await tx.contact.findUnique({ where: { id: dto.contactId } });
      if (!contact || contact.mergedIntoContactId !== null) {
        throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact introuvable.' });
      }

      const profile = await tx.companyProfile.findUnique({ where: { singletonKey: 'default' } });
      const currencyCode = profile?.currencyCode ?? 'XXX';
      const currencyExponent = profile?.currencyExponent ?? 0;

      let deliveryFeeMinor = 0;
      if (dto.deliveryZoneId) {
        const zone = await tx.deliveryZone.findUnique({ where: { id: dto.deliveryZoneId } });
        if (!zone || zone.status !== 'active') {
          throw new BadRequestException({ code: 'DELIVERY_ZONE_INVALID', message: 'Zone de livraison invalide.' });
        }
        deliveryFeeMinor = zone.defaultFeeMinor;
      }

      let subtotalMinor = 0;
      let totalDiscountMinor = 0;
      const computedLines = [];

      for (let i = 0; i < dto.lines.length; i += 1) {
        const line = dto.lines[i]!;
        const variant = await tx.productVariant.findUnique({
          where: { id: line.variantId },
          include: { product: true, prices: true }
        });
        if (!variant || variant.status !== 'active' || variant.product.status !== 'active') {
          throw new BadRequestException({
            code: 'QUOTE_VARIANT_NOT_ACTIVE',
            message: `Variante introuvable ou archivée : ${line.variantId}.`
          });
        }
        assertValidQuantityForUnit(line.quantity, variant.isIndivisible);
        const eff = selectEffectivePrice(variant.prices, now);
        if (!eff) {
          throw new BadRequestException({
            code: 'ACTIVE_PRICE_NOT_FOUND',
            message: `Aucun tarif actif pour ${variant.sku}.`
          });
        }
        const gross = Math.round(eff.amountMinor * line.quantity);
        const discount = line.discountMinor ?? 0;
        if (discount < 0 || discount > gross) {
          throw new BadRequestException({ code: 'QUOTE_DISCOUNT_INVALID', message: 'Remise invalide.' });
        }
        subtotalMinor += gross;
        totalDiscountMinor += discount;
        computedLines.push({
          variantId: variant.id,
          locationId: line.locationId ?? null,
          skuSnapshot: variant.sku,
          productNameSnapshot: variant.product.name,
          quantity: line.quantity,
          unitPriceMinor: eff.amountMinor,
          priceTypeSnapshot: eff.appliedType,
          discountMinor: discount,
          lineTotalMinor: gross - discount,
          sortOrder: i
        });
      }

      const quoteNumber = await this.numbering.allocateNextNumber('quote', tx);
      const quote = await tx.quote.create({
        data: {
          quoteNumber,
          contactId: contact.id,
          conversationId: dto.conversationId ?? null,
          assignedToId: contact.assignedToId ?? actor.userId,
          status: 'draft',
          validUntil,
          currencyCode,
          currencyExponent,
          subtotalMinor,
          discountMinor: totalDiscountMinor,
          deliveryFeeMinor,
          totalMinor: subtotalMinor - totalDiscountMinor + deliveryFeeMinor,
          deliveryZoneId: dto.deliveryZoneId ?? null,
          deliveryAddress: dto.deliveryAddress?.trim() ?? null,
          notes: dto.notes?.trim() ?? null,
          createdById: actor.userId,
          lines: { create: computedLines }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'quotes.created',
          entityType: 'quote',
          entityId: quote.id,
          afterState: { quoteNumber, totalMinor: quote.totalMinor, validUntil: validUntil.toISOString() },
          correlationId
        },
        tx
      );

      return quote;
    });
  }

  async transitionStatus(
    quoteId: string,
    target: 'sent' | 'accepted' | 'cancelled',
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const existing = await this.prisma.quote.findUnique({ where: { id: quoteId } });
    if (!existing) {
      throw new NotFoundException({ code: 'QUOTE_NOT_FOUND', message: 'Devis introuvable.' });
    }
    this.assertScope(existing, actor);
    if (existing.status === 'converted' || existing.status === 'cancelled') {
      throw new ConflictException({
        code: 'QUOTE_TERMINAL',
        message: `Le devis ${existing.quoteNumber} est déjà au statut "${existing.status}".`
      });
    }

    const updated = await this.prisma.quote.update({
      where: { id: quoteId },
      data: { status: target, version: { increment: 1 } }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: `quotes.marked_${target}`,
      entityType: 'quote',
      entityId: quoteId,
      beforeState: { status: existing.status },
      afterState: { status: target },
      correlationId
    });
    return updated;
  }

  /**
   * Conversion d'un devis en brouillon de commande contrôlé par le serveur (QA-EXT-04) :
   * - bloque un devis expiré tant que revalidateCurrentPrices !== true ;
   * - relit toujours les tarifs et statuts produits courants via OrdersService.createDraft.
   */
  async convertToOrder(
    quoteId: string,
    dto: ConvertQuoteToOrderDto,
    actor: AuthenticatedActor,
    correlationId: string,
    now: Date = new Date()
  ) {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: { lines: { orderBy: { sortOrder: 'asc' } } }
    });
    if (!quote) {
      throw new NotFoundException({ code: 'QUOTE_NOT_FOUND', message: 'Devis introuvable.' });
    }
    this.assertScope(quote, actor);

    if (quote.status === 'converted' || quote.status === 'cancelled') {
      throw new ConflictException({
        code: 'QUOTE_NOT_CONVERTIBLE',
        message: `Le devis ${quote.quoteNumber} ne peut pas être converti (statut : ${quote.status}).`
      });
    }

    const isExpired = quote.validUntil < now || quote.status === 'expired';
    if (isExpired && !dto.revalidateCurrentPrices) {
      if (quote.status !== 'expired') {
        await this.prisma.quote.update({ where: { id: quoteId }, data: { status: 'expired' } });
      }
      throw new ConflictException({
        code: 'QUOTE_EXPIRED_REVALIDATION_REQUIRED',
        message: `Le devis ${quote.quoteNumber} a expiré le ${quote.validUntil.toISOString()}. Confirmez explicitement la revalidation aux tarifs catalogue courants.`
      });
    }

    const orderDraft = await this.orders.createDraft(
      {
        contactId: quote.contactId,
        conversationId: quote.conversationId ?? undefined,
        deliveryZoneId: quote.deliveryZoneId ?? undefined,
        deliveryAddress: quote.deliveryAddress ?? undefined,
        deliveryNotes: quote.notes ?? undefined,
        lines: quote.lines.map((l) => ({
          variantId: l.variantId,
          locationId: l.locationId ?? undefined,
          quantity: Number(l.quantity),
          discountMinor: isExpired ? 0 : l.discountMinor
        }))
      },
      actor,
      correlationId
    );

    const updatedQuote = await this.prisma.quote.update({
      where: { id: quoteId },
      data: {
        status: 'converted',
        convertedOrderId: orderDraft.id,
        version: { increment: 1 }
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'quotes.converted_to_order',
      entityType: 'quote',
      entityId: quoteId,
      afterState: {
        convertedOrderId: orderDraft.id,
        wasExpiredRevalidated: isExpired,
        quoteTotalMinor: quote.totalMinor,
        orderTotalMinor: orderDraft.totalMinor
      },
      correlationId
    });

    return {
      quote: updatedQuote,
      order: orderDraft,
      revalidatedAtCurrentPrices: isExpired
    };
  }
}
