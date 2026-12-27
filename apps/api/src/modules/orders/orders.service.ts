import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { OrderReturnStatus, OrderStatus, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { selectEffectivePrice } from '../catalog/pricing.service';
import { NumberingService } from '../settings/numbering.service';
import { SettingsService } from '../settings/settings.service';
import {
  StockLedgerService,
  assertValidQuantityForUnit,
  roundStockQty
} from '../stocks/stock-ledger.service';
import { assertOrderTransitionAllowed } from './order-state-machine';
import type {
  ConfirmOrderDto,
  CreateOrderDraftDto,
  CreateOrderReturnDto,
  ModifyConfirmedOrderDto,
  OrderLineInputDto,
  ProcessOrderReturnDto,
  UpdateOrderDraftDto
} from './orders.dto';

interface ComputedOrderLine {
  variantId: string;
  locationId: string;
  skuSnapshot: string;
  productNameSnapshot: string;
  quantity: number;
  unitPriceMinor: number;
  priceTypeSnapshot: 'sale' | 'promo';
  discountMinor: number;
  lineTotalMinor: number;
  unitCostMinorSnapshot: number | null;
  sortOrder: number;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLedger: StockLedgerService,
    private readonly numbering: NumberingService,
    private readonly idempotency: IdempotencyService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService
  ) {}

  private assertOrderReadScope(
    order: { assignedToId: string | null; createdById: string },
    actor: AuthenticatedActor
  ): void {
    if (actor.permissions.includes('orders:view:all')) return;
    if (order.assignedToId !== actor.userId && order.createdById !== actor.userId) {
      throw new ForbiddenException({
        code: 'ORDER_SCOPE_FORBIDDEN',
        message: 'Vous ne pouvez consulter que les commandes de votre périmètre.'
      });
    }
  }

  private async resolveDefaultLocationId(tx: Prisma.TransactionClient): Promise<string> {
    const loc = await tx.stockLocation.findFirst({
      where: { status: 'active' },
      orderBy: [{ isDefault: 'desc' }, { code: 'asc' }]
    });
    if (!loc) {
      throw new BadRequestException({
        code: 'DEFAULT_STOCK_LOCATION_MISSING',
        message: 'Aucun emplacement de stock actif n’est configuré sur l’instance.'
      });
    }
    return loc.id;
  }

  /**
   * Calcule exclusivement côté serveur prix unitaires actifs, remises, frais de livraison et total.
   * Aucun montant issu du navigateur ou de l'IA n'est jamais accepté comme autorité (FR-CMD-003).
   */
  private async computeLinesAndTotalsTx(
    tx: Prisma.TransactionClient,
    lineInputs: OrderLineInputDto[],
    deliveryZoneId: string | null | undefined,
    atUtc: Date = new Date()
  ): Promise<{
    currencyCode: string;
    currencyExponent: number;
    subtotalMinor: number;
    discountMinor: number;
    deliveryFeeMinor: number;
    totalMinor: number;
    computedLines: ComputedOrderLine[];
  }> {
    const profile = await tx.companyProfile.findUnique({ where: { singletonKey: 'default' } });
    const currencyCode = profile?.currencyCode ?? 'XXX';
    const currencyExponent = profile?.currencyExponent ?? 0;
    const defaultLocationId = await this.resolveDefaultLocationId(tx);

    let deliveryFeeMinor = 0;
    if (deliveryZoneId) {
      const zone = await tx.deliveryZone.findUnique({ where: { id: deliveryZoneId } });
      if (!zone || zone.status !== 'active') {
        throw new BadRequestException({
          code: 'DELIVERY_ZONE_INVALID',
          message: 'Zone de livraison introuvable ou archivée.'
        });
      }
      deliveryFeeMinor = zone.defaultFeeMinor;
    }

    const computedLines: ComputedOrderLine[] = [];
    let subtotalMinor = 0;
    let totalDiscountMinor = 0;

    for (let idx = 0; idx < lineInputs.length; idx += 1) {
      const input = lineInputs[idx]!;
      const variant = await tx.productVariant.findUnique({
        where: { id: input.variantId },
        include: { product: true, prices: true }
      });

      if (!variant) {
        throw new NotFoundException({
          code: 'PRODUCT_VARIANT_NOT_FOUND',
          message: `Variante introuvable : ${input.variantId}`
        });
      }
      if (variant.status !== 'active' || variant.product.status !== 'active') {
        throw new BadRequestException({
          code: 'PRODUCT_ARCHIVED_NOT_ORDERABLE',
          message: `Le produit ou la variante (${variant.sku}) est archivé et ne peut pas être commandé.`
        });
      }

      assertValidQuantityForUnit(input.quantity, variant.isIndivisible);

      const effective = selectEffectivePrice(variant.prices, atUtc);
      if (!effective) {
        throw new BadRequestException({
          code: 'ACTIVE_PRICE_NOT_FOUND',
          message: `Aucun tarif actif n’est défini pour la variante ${variant.sku}.`
        });
      }

      const activeCost = variant.prices.find(
        (p) =>
          p.priceType === 'cost' &&
          p.validFrom <= atUtc &&
          (!p.validTo || p.validTo > atUtc)
      );

      const grossLine = Math.round(effective.amountMinor * input.quantity);
      const lineDiscount = input.discountMinor ?? 0;
      if (lineDiscount < 0 || lineDiscount > grossLine) {
        throw new BadRequestException({
          code: 'ORDER_DISCOUNT_INVALID',
          message: `Remise invalide sur la ligne ${variant.sku}.`
        });
      }

      const lineTotalMinor = grossLine - lineDiscount;
      subtotalMinor += grossLine;
      totalDiscountMinor += lineDiscount;

      computedLines.push({
        variantId: variant.id,
        locationId: input.locationId ?? defaultLocationId,
        skuSnapshot: variant.sku,
        productNameSnapshot: variant.product.name,
        quantity: input.quantity,
        unitPriceMinor: effective.amountMinor,
        priceTypeSnapshot: effective.appliedType,
        discountMinor: lineDiscount,
        lineTotalMinor,
        unitCostMinorSnapshot: activeCost ? activeCost.amountMinor : null,
        sortOrder: idx
      });
    }

    const totalMinor = subtotalMinor - totalDiscountMinor + deliveryFeeMinor;

    return {
      currencyCode,
      currencyExponent,
      subtotalMinor,
      discountMinor: totalDiscountMinor,
      deliveryFeeMinor,
      totalMinor,
      computedLines
    };
  }

  async listOrders(
    params: { status?: OrderStatus; contactId?: string; page?: number; pageSize?: number },
    actor: AuthenticatedActor
  ) {
    const page = Math.max(params.page ?? 1, 1);
    const pageSize = Math.min(Math.max(params.pageSize ?? 25, 1), 100);
    const hasGlobalScope = actor.permissions.includes('orders:view:all');
    const canViewCost = actor.permissions.includes('catalog:view_cost:all');

    const where: Prisma.SalesOrderWhereInput = {
      ...(hasGlobalScope ? {} : { OR: [{ assignedToId: actor.userId }, { createdById: actor.userId }] }),
      ...(params.status ? { status: params.status } : {}),
      ...(params.contactId ? { contactId: params.contactId } : {})
    };

    const [total, orders] = await Promise.all([
      this.prisma.salesOrder.count({ where }),
      this.prisma.salesOrder.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          contact: { select: { id: true, fullName: true } },
          lines: { orderBy: { sortOrder: 'asc' } },
          returns: true
        }
      })
    ]);

    return {
      page,
      pageSize,
      total,
      items: orders.map((order) => ({
        ...order,
        lines: order.lines.map((l) => ({
          ...l,
          quantity: Number(l.quantity),
          unitCostMinorSnapshot: canViewCost ? l.unitCostMinorSnapshot : undefined
        }))
      }))
    };
  }

  async getOrder(orderId: string, actor: AuthenticatedActor) {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id: orderId },
      include: {
        contact: { select: { id: true, fullName: true, lifecycleStatus: true } },
        lines: { orderBy: { sortOrder: 'asc' } },
        transitions: { orderBy: { createdAt: 'asc' } },
        returns: { include: { lines: true } }
      }
    });
    if (!order) {
      throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
    }
    this.assertOrderReadScope(order, actor);
    const canViewCost = actor.permissions.includes('catalog:view_cost:all');

    return {
      ...order,
      lines: order.lines.map((l) => ({
        ...l,
        quantity: Number(l.quantity),
        unitCostMinorSnapshot: canViewCost ? l.unitCostMinorSnapshot : undefined
      }))
    };
  }

  async createDraft(dto: CreateOrderDraftDto, actor: AuthenticatedActor, correlationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const contact = await tx.contact.findUnique({ where: { id: dto.contactId } });
      if (!contact || contact.mergedIntoContactId !== null) {
        throw new NotFoundException({
          code: 'CONTACT_NOT_FOUND',
          message: 'Contact introuvable ou archivé suite à fusion.'
        });
      }

      const calc = await this.computeLinesAndTotalsTx(tx, dto.lines, dto.deliveryZoneId);

      const order = await tx.salesOrder.create({
        data: {
          contactId: dto.contactId,
          conversationId: dto.conversationId ?? null,
          assignedToId: contact.assignedToId ?? actor.userId,
          status: 'draft',
          returnStatus: 'none',
          summaryRevision: 1,
          currencyCode: calc.currencyCode,
          currencyExponent: calc.currencyExponent,
          subtotalMinor: calc.subtotalMinor,
          discountMinor: calc.discountMinor,
          deliveryFeeMinor: calc.deliveryFeeMinor,
          totalMinor: calc.totalMinor,
          deliveryZoneId: dto.deliveryZoneId ?? null,
          deliveryAddress: dto.deliveryAddress?.trim() ?? null,
          deliveryNotes: dto.deliveryNotes?.trim() ?? null,
          createdById: actor.userId,
          lines: { create: calc.computedLines },
          transitions: {
            create: {
              fromStatus: null,
              toStatus: 'draft',
              actorType: 'user',
              actorId: actor.userId,
              summaryRevision: 1,
              correlationId
            }
          }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'orders.draft_created',
          entityType: 'sales_order',
          entityId: order.id,
          afterState: { totalMinor: order.totalMinor, lineCount: order.lines.length },
          correlationId
        },
        tx
      );

      return order;
    });
  }

  async updateDraft(
    orderId: string,
    dto: UpdateOrderDraftDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.salesOrder.findUnique({ where: { id: orderId } });
      if (!existing) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }
      if (existing.status !== 'draft' && existing.status !== 'awaiting_confirmation') {
        throw new ConflictException({
          code: 'ORDER_NOT_EDITABLE_AS_DRAFT',
          message: `Un brouillon ne peut plus être modifié dans l’état ${existing.status}.`
        });
      }

      const nextZoneId =
        dto.deliveryZoneId !== undefined ? dto.deliveryZoneId : existing.deliveryZoneId;
      const calc = await this.computeLinesAndTotalsTx(tx, dto.lines, nextZoneId);
      const nextRevision = existing.summaryRevision + 1;

      await tx.orderLine.deleteMany({ where: { orderId } });
      const updated = await tx.salesOrder.update({
        where: { id: orderId },
        data: {
          status: 'draft',
          summaryRevision: nextRevision,
          subtotalMinor: calc.subtotalMinor,
          discountMinor: calc.discountMinor,
          deliveryFeeMinor: calc.deliveryFeeMinor,
          totalMinor: calc.totalMinor,
          deliveryZoneId: nextZoneId,
          ...(dto.deliveryAddress !== undefined ? { deliveryAddress: dto.deliveryAddress.trim() } : {}),
          ...(dto.deliveryNotes !== undefined ? { deliveryNotes: dto.deliveryNotes.trim() } : {}),
          version: { increment: 1 },
          lines: { create: calc.computedLines }
        },
        include: { lines: true }
      });

      if (existing.status === 'awaiting_confirmation') {
        await tx.orderTransition.create({
          data: {
            orderId,
            fromStatus: 'awaiting_confirmation',
            toStatus: 'draft',
            actorType: 'user',
            actorId: actor.userId,
            reason: 'Modification du brouillon (révision récapitulatif incrémentée)',
            summaryRevision: nextRevision,
            correlationId
          }
        });
      }

      return updated;
    });
  }

  async presentSummary(orderId: string, actor: AuthenticatedActor, correlationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.salesOrder.findUnique({
        where: { id: orderId },
        include: { lines: true }
      });
      if (!existing) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }
      assertOrderTransitionAllowed(existing.status, 'awaiting_confirmation');

      const updated = await tx.salesOrder.update({
        where: { id: orderId },
        data: { status: 'awaiting_confirmation', version: { increment: 1 } },
        include: { lines: true }
      });

      await tx.orderTransition.create({
        data: {
          orderId,
          fromStatus: existing.status,
          toStatus: 'awaiting_confirmation',
          actorType: 'user',
          actorId: actor.userId,
          summaryRevision: existing.summaryRevision,
          correlationId
        }
      });

      return updated;
    });
  }

  /**
   * Confirmation atomique idempotente en 10 étapes (Domain Model §8.1, Workflows §4.3).
   * Couvre QA-WF-01 (concurrence dernière unité) et QA-WF-02 (changement de prix après récapitulatif).
   */
  async confirmOrder(
    orderId: string,
    dto: ConfirmOrderDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const allowBackorderSetting = await this.settings.getSettingValue<boolean>(
      'stocks.allow_backorder_override',
      false
    );

    const idempResult = await this.idempotency.execute({
      scope: `orders.confirm:${orderId}`,
      idempotencyKey: dto.idempotencyKey,
      requestPayload: {
        orderId,
        expectedSummaryRevision: dto.expectedSummaryRevision,
        requestBackorderOverride: dto.requestBackorderOverride ?? false
      },
      execute: async () => {
        const confirmed = await this.prisma.$transaction(async (tx) => {
          const order = await tx.salesOrder.findUnique({
            where: { id: orderId },
            include: { lines: { orderBy: { sortOrder: 'asc' } } }
          });
          if (!order) {
            throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
          }

          assertOrderTransitionAllowed(order.status, 'confirmed');

          if (order.summaryRevision !== dto.expectedSummaryRevision) {
            throw new ConflictException({
              code: 'ORDER_SUMMARY_REVISION_STALE',
              message: 'Le récapitulatif a été modifié depuis sa présentation. Veuillez revalider la révision courante.',
              details: {
                expectedSummaryRevision: dto.expectedSummaryRevision,
                currentSummaryRevision: order.summaryRevision
              }
            });
          }

          // Étape 2 — Relecture live des produits (non archivés), prix actifs et frais de zone
          const liveCalc = await this.computeLinesAndTotalsTx(
            tx,
            order.lines.map((l) => ({
              variantId: l.variantId,
              locationId: l.locationId,
              quantity: Number(l.quantity),
              discountMinor: l.discountMinor
            })),
            order.deliveryZoneId
          );

          // QA-WF-02 : détection stricte de changement de prix / frais entre récapitulatif et confirmation
          const changedLines: Array<{
            variantId: string;
            sku: string;
            previousUnitPriceMinor: number;
            currentUnitPriceMinor: number;
          }> = [];
          for (let i = 0; i < order.lines.length; i += 1) {
            const snap = order.lines[i]!;
            const live = liveCalc.computedLines[i]!;
            if (snap.unitPriceMinor !== live.unitPriceMinor) {
              changedLines.push({
                variantId: snap.variantId,
                sku: snap.skuSnapshot,
                previousUnitPriceMinor: snap.unitPriceMinor,
                currentUnitPriceMinor: live.unitPriceMinor
              });
            }
          }

          if (changedLines.length > 0 || liveCalc.totalMinor !== order.totalMinor) {
            throw new ConflictException({
              code: 'ORDER_PRICE_CHANGED',
              message:
                'Un tarif ou frais de livraison a changé depuis le récapitulatif présenté. Confirmation refusée : veuillez générer un nouveau récapitulatif.',
              details: {
                previousTotalMinor: order.totalMinor,
                currentTotalMinor: liveCalc.totalMinor,
                changedLines
              }
            });
          }

          // Étapes 3-5-8 — Verrouillage déterministe & réservation atomique de stock
          const reservation = await this.stockLedger.reserveForOrderTx(
            tx,
            {
              orderId: order.id,
              lines: order.lines.map((l) => ({
                orderLineId: l.id,
                variantId: l.variantId,
                locationId: l.locationId,
                quantity: Number(l.quantity)
              })),
              actor,
              correlationId,
              requestBackorderOverride: dto.requestBackorderOverride,
              overrideReason: dto.overrideReason
            },
            allowBackorderSetting
          );

          // Étape 6 — Allocation atomique du numéro de commande
          const orderNumber = await this.numbering.allocateNextNumber('sales_order', tx);

          // Étape 7-9 — Passage à confirmed + conversion prospect -> client + transition + audit + outbox
          const updatedOrder = await tx.salesOrder.update({
            where: { id: order.id },
            data: {
              orderNumber,
              status: 'confirmed',
              isBackorderOverride: reservation.isBackorderOverride,
              confirmedAt: new Date(),
              confirmedById: actor.userId,
              version: { increment: 1 }
            },
            include: { lines: true }
          });

          await tx.contact.updateMany({
            where: { id: order.contactId, lifecycleStatus: 'prospect' },
            data: { lifecycleStatus: 'customer' }
          });

          await tx.orderTransition.create({
            data: {
              orderId: order.id,
              fromStatus: order.status,
              toStatus: 'confirmed',
              actorType: 'user',
              actorId: actor.userId,
              reason: reservation.isBackorderOverride
                ? `Confirmation avec dérogation hors-stock : ${dto.overrideReason}`
                : 'Confirmation commande',
              summaryRevision: order.summaryRevision,
              correlationId
            }
          });

          await this.audit.record(
            {
              actorType: 'user',
              actorId: actor.userId,
              action: 'orders.confirmed',
              entityType: 'sales_order',
              entityId: order.id,
              afterState: {
                orderNumber,
                totalMinor: updatedOrder.totalMinor,
                reservationId: reservation.id,
                isBackorderOverride: reservation.isBackorderOverride
              },
              correlationId
            },
            tx
          );

          await this.outbox.enqueue(
            {
              aggregateType: 'sales_order',
              aggregateId: order.id,
              eventType: 'order.confirmed',
              payload: {
                orderId: order.id,
                orderNumber,
                contactId: order.contactId,
                totalMinor: updatedOrder.totalMinor,
                currencyCode: updatedOrder.currencyCode
              },
              correlationId
            },
            tx
          );

          return {
            order: updatedOrder,
            reservationId: reservation.id
          };
        });

        return { status: 200, body: confirmed };
      }
    });

    return {
      replayed: idempResult.replayed,
      ...idempResult.body
    };
  }

  async advancePreparation(
    orderId: string,
    targetStatus: 'preparing' | 'ready',
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({ where: { id: orderId } });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }
      assertOrderTransitionAllowed(order.status, targetStatus);

      const updated = await tx.salesOrder.update({
        where: { id: orderId },
        data: { status: targetStatus, version: { increment: 1 } }
      });

      await tx.orderTransition.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: targetStatus,
          actorType: 'user',
          actorId: actor.userId,
          summaryRevision: order.summaryRevision,
          correlationId
        }
      });

      await this.outbox.enqueue(
        {
          aggregateType: 'sales_order',
          aggregateId: orderId,
          eventType: targetStatus === 'preparing' ? 'order.preparing' : 'order.ready',
          payload: { orderId, orderNumber: order.orderNumber, status: targetStatus },
          correlationId
        },
        tx
      );
      return updated;
    });
  }

  /**
   * Modification d'une commande confirmée avant sortie livraison (Workflows §4.5) :
   * recalcule les réservations et remplace les snapshots dans une seule transaction.
   */
  async modifyConfirmedOrder(
    orderId: string,
    dto: ModifyConfirmedOrderDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const allowBackorderSetting = await this.settings.getSettingValue<boolean>(
      'stocks.allow_backorder_override',
      false
    );

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({
        where: { id: orderId },
        include: { lines: true }
      });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }
      if (!['confirmed', 'preparing', 'ready'].includes(order.status)) {
        throw new ConflictException({
          code: 'ORDER_MODIFICATION_FORBIDDEN_IN_STATUS',
          message: `Impossible de modifier les lignes d’une commande en état ${order.status}.`
        });
      }

      const activeReservations = await tx.stockReservation.findMany({
        where: { orderId, status: 'active' }
      });
      for (const res of activeReservations) {
        await this.stockLedger.releaseReservationTx(
          tx,
          res.id,
          actor,
          `Libération avant révision commande ${order.orderNumber ?? order.id} : ${dto.reason}`,
          correlationId
        );
      }

      const calc = await this.computeLinesAndTotalsTx(tx, dto.lines, order.deliveryZoneId);
      const nextRevision = order.summaryRevision + 1;

      await tx.orderLine.deleteMany({ where: { orderId } });
      const updated = await tx.salesOrder.update({
        where: { id: orderId },
        data: {
          summaryRevision: nextRevision,
          subtotalMinor: calc.subtotalMinor,
          discountMinor: calc.discountMinor,
          deliveryFeeMinor: calc.deliveryFeeMinor,
          totalMinor: calc.totalMinor,
          version: { increment: 1 },
          lines: { create: calc.computedLines }
        },
        include: { lines: true }
      });

      await this.stockLedger.reserveForOrderTx(
        tx,
        {
          orderId,
          lines: updated.lines.map((l) => ({
            orderLineId: l.id,
            variantId: l.variantId,
            locationId: l.locationId,
            quantity: Number(l.quantity)
          })),
          actor,
          correlationId
        },
        allowBackorderSetting
      );

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'orders.modified_after_confirmation',
          entityType: 'sales_order',
          entityId: orderId,
          beforeState: { totalMinor: order.totalMinor, summaryRevision: order.summaryRevision },
          afterState: { totalMinor: updated.totalMinor, summaryRevision: nextRevision },
          reason: dto.reason,
          correlationId
        },
        tx
      );

      return updated;
    });
  }

  /**
   * Annulation avant livraison (QA-WF-03) : libère exactement une fois la réservation active
   * sans toucher au stock physique ; refuse toute annulation simple après `delivered`.
   */
  async cancelOrder(
    orderId: string,
    reason: string,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({ where: { id: orderId } });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }
      if (order.status === 'delivered') {
        throw new ConflictException({
          code: 'ORDER_ALREADY_DELIVERED_USE_RETURN',
          message:
            'L’annulation simple d’une commande livrée est interdite. Créez un dossier de retour (order_return).'
        });
      }
      if (order.status === 'cancelled') {
        return { order, releasedReservations: 0 };
      }

      assertOrderTransitionAllowed(order.status, 'cancelled');

      const activeReservations = await tx.stockReservation.findMany({
        where: { orderId, status: 'active' }
      });
      let releasedReservations = 0;
      for (const res of activeReservations) {
        const result = await this.stockLedger.releaseReservationTx(
          tx,
          res.id,
          actor,
          `Annulation commande ${order.orderNumber ?? order.id} : ${reason}`,
          correlationId
        );
        if (result.released) releasedReservations += 1;
      }

      const updated = await tx.salesOrder.update({
        where: { id: orderId },
        data: { status: 'cancelled', version: { increment: 1 } }
      });

      await tx.orderTransition.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: 'cancelled',
          actorType: 'user',
          actorId: actor.userId,
          reason,
          summaryRevision: order.summaryRevision,
          correlationId
        }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'orders.cancelled',
          entityType: 'sales_order',
          entityId: orderId,
          beforeState: { status: order.status },
          afterState: { status: 'cancelled', releasedReservations },
          reason,
          correlationId
        },
        tx
      );

      await this.outbox.enqueue(
        {
          aggregateType: 'sales_order',
          aggregateId: orderId,
          eventType: 'order.cancelled',
          payload: { orderId, orderNumber: order.orderNumber, reason },
          correlationId
        },
        tx
      );

      return { order: updated, releasedReservations };
    });
  }

  /**
   * Création d'un dossier de retour post-livraison (US-06.03, Workflows §4.5).
   * Ne modifie pas le stock avant contrôle qualité et décision de remise en stock.
   */
  async createReturn(
    orderId: string,
    dto: CreateOrderReturnDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.salesOrder.findUnique({
        where: { id: orderId },
        include: { lines: true, returns: { include: { lines: true } } }
      });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Commande introuvable.' });
      }
      if (order.status !== 'delivered') {
        throw new ConflictException({
          code: 'ORDER_RETURN_REQUIRES_DELIVERED',
          message: 'Un retour post-livraison ne peut être ouvert que sur une commande livrée.'
        });
      }

      const lineMap = new Map(order.lines.map((l) => [l.id, l]));
      const alreadyReturnedByLine = new Map<string, number>();
      for (const ret of order.returns) {
        if (ret.status === 'rejected') continue;
        for (const rl of ret.lines) {
          alreadyReturnedByLine.set(
            rl.orderLineId,
            roundStockQty((alreadyReturnedByLine.get(rl.orderLineId) ?? 0) + Number(rl.quantityReturned))
          );
        }
      }

      const returnLinesData = [];
      for (const item of dto.lines) {
        const orderLine = lineMap.get(item.orderLineId);
        if (!orderLine) {
          throw new BadRequestException({
            code: 'ORDER_LINE_NOT_FOUND',
            message: `Ligne de commande introuvable : ${item.orderLineId}`
          });
        }
        const orderedQty = Number(orderLine.quantity);
        const alreadyReturned = alreadyReturnedByLine.get(orderLine.id) ?? 0;
        if (roundStockQty(alreadyReturned + item.quantityReturned) > orderedQty) {
          throw new BadRequestException({
            code: 'RETURN_QUANTITY_EXCEEDS_ORDERED',
            message: `Quantité retournée supérieure à la quantité livrée sur ${orderLine.skuSnapshot}.`
          });
        }
        returnLinesData.push({
          orderLineId: orderLine.id,
          variantId: orderLine.variantId,
          locationId: orderLine.locationId,
          quantityReturned: item.quantityReturned,
          itemCondition: 'resellable' as const,
          restockApproved: false
        });
      }

      const returnNumber = await this.numbering.allocateNextNumber('order_return', tx);
      const orderReturn = await tx.orderReturn.create({
        data: {
          returnNumber,
          orderId,
          status: 'requested',
          reason: dto.reason.trim(),
          createdById: actor.userId,
          lines: { create: returnLinesData }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'orders.return_requested',
          entityType: 'order_return',
          entityId: orderReturn.id,
          afterState: { orderId, returnNumber, lineCount: returnLinesData.length },
          reason: dto.reason.trim(),
          correlationId
        },
        tx
      );

      return orderReturn;
    });
  }

  /**
   * Validation contrôle qualité et remise en stock compensatoire d'un retour (Workflows §4.5).
   * Le mouvement physique positif `return_restock` n'est écrit QUE pour les lignes
   * `itemCondition === 'resellable' && restockApproved === true`.
   */
  async processReturn(
    returnId: string,
    dto: ProcessOrderReturnDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const orderReturn = await tx.orderReturn.findUnique({
        where: { id: returnId },
        include: {
          lines: true,
          order: { include: { lines: true, returns: { include: { lines: true } } } }
        }
      });
      if (!orderReturn) {
        throw new NotFoundException({ code: 'ORDER_RETURN_NOT_FOUND', message: 'Retour introuvable.' });
      }
      if (orderReturn.status === 'restocked' || orderReturn.status === 'rejected') {
        throw new ConflictException({
          code: 'ORDER_RETURN_ALREADY_FINALIZED',
          message: `Ce retour est déjà clôturé (${orderReturn.status}).`
        });
      }

      if (dto.decision === 'rejected') {
        const rejected = await tx.orderReturn.update({
          where: { id: returnId },
          data: { status: 'rejected', validatedById: actor.userId, validatedAt: new Date() },
          include: { lines: true }
        });
        await this.audit.record(
          {
            actorType: 'user',
            actorId: actor.userId,
            action: 'orders.return_rejected',
            entityType: 'order_return',
            entityId: returnId,
            reason: dto.reason ?? null,
            correlationId
          },
          tx
        );
        return rejected;
      }

      const decisionsMap = new Map(
        (dto.lineDecisions ?? []).map((d) => [d.returnLineId, d])
      );
      let restockedMovements = 0;

      for (const line of orderReturn.lines) {
        const dec = decisionsMap.get(line.id);
        const condition = dec?.itemCondition ?? line.itemCondition;
        const approveRestock = dec ? dec.restockApproved : true;

        let movementId: string | null = null;
        if (condition === 'resellable' && approveRestock) {
          const movement = await this.stockLedger.applyMovementTx(tx, {
            variantId: line.variantId,
            locationId: line.locationId,
            movementType: 'return_restock',
            deltaPhysical: Number(line.quantityReturned),
            deltaReserved: 0,
            reason: `Remise en stock retour ${orderReturn.returnNumber}`,
            sourceType: 'order_return',
            sourceId: orderReturn.id,
            idempotencyKey: `return_restock:${orderReturn.id}:${line.id}`,
            actorId: actor.userId,
            correlationId
          });
          movementId = movement.id;
          restockedMovements += 1;
        }

        await tx.orderReturnLine.update({
          where: { id: line.id },
          data: {
            itemCondition: condition,
            restockApproved: condition === 'resellable' && approveRestock,
            stockMovementId: movementId
          }
        });
      }

      // Recalculer sales_order.return_status (partial vs full)
      const orderedTotal = orderReturn.order.lines.reduce(
        (sum, l) => roundStockQty(sum + Number(l.quantity)),
        0
      );
      const returnedTotal = orderReturn.order.returns
        .filter((r) => r.status !== 'rejected')
        .flatMap((r) => r.lines)
        .reduce((sum, rl) => roundStockQty(sum + Number(rl.quantityReturned)), 0);

      const nextReturnStatus: OrderReturnStatus =
        returnedTotal >= orderedTotal ? 'full' : returnedTotal > 0 ? 'partial' : 'none';

      await tx.salesOrder.update({
        where: { id: orderReturn.orderId },
        data: { returnStatus: nextReturnStatus, version: { increment: 1 } }
      });

      const finalized = await tx.orderReturn.update({
        where: { id: returnId },
        data: { status: 'restocked', validatedById: actor.userId, validatedAt: new Date() },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'orders.return_processed',
          entityType: 'order_return',
          entityId: returnId,
          afterState: {
            orderId: orderReturn.orderId,
            returnStatus: nextReturnStatus,
            restockedMovements
          },
          correlationId
        },
        tx
      );

      return finalized;
    });
  }
}
