import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { Prisma, StockMovement, StockMovementType } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { SettingsService } from '../settings/settings.service';
import type { CreateStockLocationDto } from './stocks.dto';

export interface ApplyMovementInput {
  variantId: string;
  locationId: string;
  movementType: StockMovementType;
  deltaPhysical: number;
  deltaReserved: number;
  reason: string;
  sourceType?: string | null;
  sourceId?: string | null;
  idempotencyKey?: string | null;
  actorId?: string | null;
  correlationId: string;
  allowNegativePhysical?: boolean;
}

export interface ReserveOrderLineInput {
  orderLineId: string;
  variantId: string;
  locationId: string;
  quantity: number;
}

export interface ReserveForOrderInput {
  orderId: string;
  lines: ReserveOrderLineInput[];
  actor: AuthenticatedActor;
  correlationId: string;
  requestBackorderOverride?: boolean;
  overrideReason?: string;
}

export interface StockShortageDetail {
  variantId: string;
  locationId: string;
  requestedQty: number;
  availableQty: number;
}

interface LockedBalanceRow {
  id: string;
  variant_id: string;
  location_id: string;
  physical_qty: unknown;
  reserved_qty: unknown;
  version: number;
}

export function assertValidQuantityForUnit(quantity: number, isIndivisible: boolean): void {
  if (!Number.isFinite(quantity)) {
    throw new BadRequestException({
      code: 'STOCK_QUANTITY_INVALID',
      message: 'La quantité doit être un nombre valide.'
    });
  }
  if (isIndivisible && !Number.isInteger(quantity)) {
    throw new BadRequestException({
      code: 'STOCK_UNIT_INDIVISIBLE',
      message: 'Cette variante est indivisible : la quantité doit être un entier.'
    });
  }
}

export function roundStockQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Grand livre de stock append-only et moteur de réservations anti-double-vente (ADR-0009).
 * Invariant absolu : aucune écriture sur `stock_balance` ne se produit sans mouvement
 * correspondant dans `stock_movement` au sein de la même transaction PostgreSQL.
 */
@Injectable()
export class StockLedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly settings: SettingsService
  ) {}

  async listLocations() {
    return this.prisma.stockLocation.findMany({ orderBy: [{ isDefault: 'desc' }, { code: 'asc' }] });
  }

  async createLocation(
    dto: CreateStockLocationDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.stockLocation.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'STOCK_LOCATION_CODE_EXISTS',
        message: 'Un emplacement de stock existe déjà avec ce code.'
      });
    }

    const location = await this.prisma.stockLocation.create({
      data: {
        code,
        label: dto.label.trim(),
        locationType: dto.locationType ?? 'warehouse',
        deliveryZoneId: dto.deliveryZoneId ?? null,
        isDefault: false,
        status: 'active'
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'stocks.location_created',
      entityType: 'stock_location',
      entityId: location.id,
      afterState: { code: location.code, label: location.label },
      correlationId
    });
    return location;
  }

  async listBalances(params: { locationId?: string; variantId?: string }) {
    const balances = await this.prisma.stockBalance.findMany({
      where: {
        ...(params.locationId ? { locationId: params.locationId } : {}),
        ...(params.variantId ? { variantId: params.variantId } : {})
      },
      include: {
        location: true,
        variant: { include: { product: true } }
      },
      orderBy: [{ location: { code: 'asc' } }, { variant: { sku: 'asc' } }]
    });

    return balances.map((b) => {
      const physicalQty = Number(b.physicalQty);
      const reservedQty = Number(b.reservedQty);
      const availableQty = roundStockQty(physicalQty - reservedQty);
      const threshold = b.variant.lowStockThreshold !== null ? Number(b.variant.lowStockThreshold) : null;
      return {
        id: b.id,
        variantId: b.variantId,
        sku: b.variant.sku,
        variantLabel: b.variant.label,
        productName: b.variant.product.name,
        unitCode: b.variant.unitCode,
        isIndivisible: b.variant.isIndivisible,
        locationId: b.locationId,
        locationCode: b.location.code,
        locationLabel: b.location.label,
        physicalQty,
        reservedQty,
        availableQty,
        lowStockThreshold: threshold,
        isBelowThreshold: threshold !== null && availableQty <= threshold,
        version: b.version,
        updatedAt: b.updatedAt.toISOString()
      };
    });
  }

  async listMovements(params: { variantId?: string; locationId?: string; limit?: number }) {
    const take = Math.min(Math.max(params.limit ?? 50, 1), 200);
    return this.prisma.stockMovement.findMany({
      where: {
        ...(params.variantId ? { variantId: params.variantId } : {}),
        ...(params.locationId ? { locationId: params.locationId } : {})
      },
      include: {
        variant: { select: { sku: true, label: true } },
        location: { select: { code: true, label: true } }
      },
      orderBy: { createdAt: 'desc' },
      take
    });
  }

  async getLowStockAlerts() {
    const balances = await this.listBalances({});
    return balances.filter((b) => b.isBelowThreshold);
  }

  async recordManualEntry(
    params: {
      variantId: string;
      locationId: string;
      quantity: number;
      reason: string;
      sourceId?: string;
      idempotencyKey?: string;
      isInitial?: boolean;
    },
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (params.quantity <= 0) {
      throw new BadRequestException({
        code: 'STOCK_QUANTITY_MUST_BE_POSITIVE',
        message: 'La quantité d’entrée doit être strictement positive.'
      });
    }

    return this.prisma.$transaction((tx) =>
      this.applyMovementTx(tx, {
        variantId: params.variantId,
        locationId: params.locationId,
        movementType: params.isInitial ? 'initial_entry' : 'entry',
        deltaPhysical: params.quantity,
        deltaReserved: 0,
        reason: params.reason,
        sourceType: 'manual_entry',
        sourceId: params.sourceId ?? null,
        idempotencyKey: params.idempotencyKey ?? null,
        actorId: actor.userId,
        correlationId
      })
    );
  }

  async recordManualExitOrLoss(
    params: {
      variantId: string;
      locationId: string;
      quantity: number;
      reason: string;
      movementType: 'exit' | 'loss';
      sourceId?: string;
      idempotencyKey?: string;
    },
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (params.quantity <= 0) {
      throw new BadRequestException({
        code: 'STOCK_QUANTITY_MUST_BE_POSITIVE',
        message: 'La quantité de sortie doit être strictement positive.'
      });
    }

    return this.prisma.$transaction((tx) =>
      this.applyMovementTx(tx, {
        variantId: params.variantId,
        locationId: params.locationId,
        movementType: params.movementType,
        deltaPhysical: -params.quantity,
        deltaReserved: 0,
        reason: params.reason,
        sourceType: params.movementType === 'loss' ? 'stock_loss' : 'manual_exit',
        sourceId: params.sourceId ?? null,
        idempotencyKey: params.idempotencyKey ?? null,
        actorId: actor.userId,
        correlationId,
        allowNegativePhysical: false
      })
    );
  }

  async recordManualAdjustment(
    params: {
      variantId: string;
      locationId: string;
      deltaPhysical: number;
      reason: string;
      idempotencyKey?: string;
    },
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (params.deltaPhysical === 0) {
      throw new BadRequestException({
        code: 'ADJUSTMENT_ZERO_NOT_ALLOWED',
        message: 'Un ajustement doit modifier le stock d’une valeur non nulle.'
      });
    }

    return this.prisma.$transaction((tx) =>
      this.applyMovementTx(tx, {
        variantId: params.variantId,
        locationId: params.locationId,
        movementType: 'adjustment',
        deltaPhysical: params.deltaPhysical,
        deltaReserved: 0,
        reason: params.reason,
        sourceType: 'manual_adjustment',
        idempotencyKey: params.idempotencyKey ?? null,
        actorId: actor.userId,
        correlationId,
        allowNegativePhysical: false
      })
    );
  }

  /**
   * Réservation atomique anti-double-vente pour une commande (US-04.02, QA-WF-01).
   * Trie les clés (variantId, locationId) dans un ordre déterministe avant SELECT ... FOR UPDATE
   * pour prévenir tout deadlock en concurrence.
   */
  async reserveForOrder(input: ReserveForOrderInput) {
    const allowBackorderSetting = await this.settings.getSettingValue<boolean>(
      'stocks.allow_backorder_override',
      false
    );

    return this.prisma.$transaction((tx) =>
      this.reserveForOrderTx(tx, input, allowBackorderSetting)
    );
  }

  /**
   * Variante transactionnelle réutilisée par OrdersService.confirmOrder afin que les
   * 10 étapes de confirmation commande + réservation stock s'exécutent dans UNE seule transaction.
   */
  async reserveForOrderTx(
    tx: Prisma.TransactionClient,
    input: ReserveForOrderInput,
    allowBackorderSetting: boolean
  ) {
    if (input.lines.length === 0) {
      throw new BadRequestException({
        code: 'RESERVATION_EMPTY_LINES',
        message: 'Impossible de réserver un stock sans ligne de commande.'
      });
    }

    const sortedLines = [...input.lines].sort((a, b) =>
      `${a.variantId}:${a.locationId}`.localeCompare(`${b.variantId}:${b.locationId}`)
    );

    const shortages: StockShortageDetail[] = [];

    // 1. Verrouiller chaque solde dans l'ordre déterministe et valider unités + disponibilités.
    for (const line of sortedLines) {
      if (line.quantity <= 0) {
        throw new BadRequestException({
          code: 'RESERVATION_QUANTITY_INVALID',
          message: 'La quantité à réserver doit être strictement positive.'
        });
      }
      const variant = await tx.productVariant.findUnique({ where: { id: line.variantId } });
      if (!variant) {
        throw new NotFoundException({
          code: 'PRODUCT_VARIANT_NOT_FOUND',
          message: `Variante introuvable : ${line.variantId}`
        });
      }
      assertValidQuantityForUnit(line.quantity, variant.isIndivisible);

      const balance = await this.lockOrInitBalanceTx(tx, line.variantId, line.locationId);
      const availableQty = roundStockQty(balance.physicalQty - balance.reservedQty);

      if (availableQty < line.quantity) {
        shortages.push({
          variantId: line.variantId,
          locationId: line.locationId,
          requestedQty: line.quantity,
          availableQty
        });
      }
    }

    let isBackorderOverride = false;
    if (shortages.length > 0) {
      if (!input.requestBackorderOverride) {
        throw new ConflictException({
          code: 'INSUFFICIENT_STOCK',
          message: 'Stock disponible insuffisant pour confirmer la réservation.',
          details: { shortages }
        });
      }
      if (!allowBackorderSetting) {
        throw new ForbiddenException({
          code: 'BACKORDER_OVERRIDE_DISABLED',
          message: 'La dérogation hors-stock est désactivée dans la configuration de l’instance.'
        });
      }
      if (!input.actor.permissions.includes('stocks:override_backorder:all')) {
        throw new ForbiddenException({
          code: 'BACKORDER_OVERRIDE_FORBIDDEN',
          message: 'Permission dédiée requise pour accorder une dérogation hors-stock.'
        });
      }
      if (!input.overrideReason || input.overrideReason.trim().length < 5) {
        throw new BadRequestException({
          code: 'BACKORDER_OVERRIDE_REASON_REQUIRED',
          message: 'Un motif explicite (minimum 5 caractères) est obligatoire pour une dérogation hors-stock.'
        });
      }
      isBackorderOverride = true;
    }

    // 2. Créer la réservation et les mouvements atomiquement.
    const reservation = await tx.stockReservation.create({
      data: {
        orderId: input.orderId,
        status: 'active',
        isBackorderOverride,
        overrideReason: isBackorderOverride ? input.overrideReason!.trim() : null,
        overrideApprovedById: isBackorderOverride ? input.actor.userId : null,
        lines: {
          create: sortedLines.map((l) => ({
            orderLineId: l.orderLineId,
            variantId: l.variantId,
            locationId: l.locationId,
            quantity: l.quantity,
            status: 'active'
          }))
        }
      },
      include: { lines: true }
    });

    for (const line of sortedLines) {
      await this.applyMovementTx(tx, {
        variantId: line.variantId,
        locationId: line.locationId,
        movementType: 'reservation',
        deltaPhysical: 0,
        deltaReserved: line.quantity,
        reason: isBackorderOverride
          ? `Réservation commande ${input.orderId} (dérogation hors-stock : ${input.overrideReason!.trim()})`
          : `Réservation commande ${input.orderId}`,
        sourceType: 'stock_reservation',
        sourceId: reservation.id,
        idempotencyKey: `reserve:${reservation.id}:${line.orderLineId}`,
        actorId: input.actor.userId,
        correlationId: input.correlationId,
        allowNegativePhysical: true
      });
    }

    await this.audit.record(
      {
        actorType: 'user',
        actorId: input.actor.userId,
        action: isBackorderOverride ? 'stocks.reserved_with_override' : 'stocks.reserved',
        entityType: 'stock_reservation',
        entityId: reservation.id,
        afterState: {
          orderId: input.orderId,
          isBackorderOverride,
          lineCount: sortedLines.length
        },
        reason: isBackorderOverride ? input.overrideReason!.trim() : null,
        correlationId: input.correlationId
      },
      tx
    );

    await this.outbox.enqueue(
      {
        aggregateType: 'stock_reservation',
        aggregateId: reservation.id,
        eventType: 'stock.reserved',
        payload: { reservationId: reservation.id, orderId: input.orderId, isBackorderOverride },
        correlationId: input.correlationId
      },
      tx
    );

    return reservation;
  }

  /**
   * Libération idempotente d'une réservation sur annulation avant livraison (QA-WF-03).
   */
  async releaseReservation(
    reservationId: string,
    actor: AuthenticatedActor,
    reason: string,
    correlationId: string
  ) {
    return this.prisma.$transaction((tx) =>
      this.releaseReservationTx(tx, reservationId, actor, reason, correlationId)
    );
  }

  async releaseReservationTx(
    tx: Prisma.TransactionClient,
    reservationId: string,
    actor: AuthenticatedActor,
    reason: string,
    correlationId: string
  ) {
    const reservation = await tx.stockReservation.findUnique({
      where: { id: reservationId },
      include: { lines: true }
    });
    if (!reservation) {
      throw new NotFoundException({
        code: 'STOCK_RESERVATION_NOT_FOUND',
        message: 'Réservation de stock introuvable.'
      });
    }
    if (reservation.status === 'released') {
      return { reservation, released: false };
    }
    if (reservation.status === 'consumed') {
      throw new ConflictException({
        code: 'RESERVATION_ALREADY_CONSUMED',
        message: 'Impossible de libérer une réservation déjà déstockée à la livraison.'
      });
    }

    const sortedLines = [...reservation.lines].sort((a, b) =>
      `${a.variantId}:${a.locationId}`.localeCompare(`${b.variantId}:${b.locationId}`)
    );

    for (const line of sortedLines) {
      if (line.status !== 'active') continue;
      await this.applyMovementTx(tx, {
        variantId: line.variantId,
        locationId: line.locationId,
        movementType: 'release',
        deltaPhysical: 0,
        deltaReserved: -Number(line.quantity),
        reason,
        sourceType: 'stock_reservation',
        sourceId: reservation.id,
        idempotencyKey: `release:${reservation.id}:${line.id}`,
        actorId: actor.userId,
        correlationId,
        allowNegativePhysical: true
      });
    }

    await tx.reservationLine.updateMany({
      where: { reservationId, status: 'active' },
      data: { status: 'released' }
    });

    const updated = await tx.stockReservation.update({
      where: { id: reservationId },
      data: { status: 'released' },
      include: { lines: true }
    });

    await this.audit.record(
      {
        actorType: 'user',
        actorId: actor.userId,
        action: 'stocks.reservation_released',
        entityType: 'stock_reservation',
        entityId: reservationId,
        reason,
        correlationId
      },
      tx
    );

    return { reservation: updated, released: true };
  }

  /**
   * Consommation atomique et idempotente d'une réservation à la livraison (QA-WF-04) :
   * déduit simultanément le stock physique et le stock réservé une seule fois.
   */
  async consumeReservationOnDelivery(
    reservationId: string,
    deliveryIdempotencyKey: string,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    return this.prisma.$transaction((tx) =>
      this.consumeReservationOnDeliveryTx(
        tx,
        reservationId,
        deliveryIdempotencyKey,
        actor,
        correlationId
      )
    );
  }

  async consumeReservationOnDeliveryTx(
    tx: Prisma.TransactionClient,
    reservationId: string,
    deliveryIdempotencyKey: string,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
      const reservation = await tx.stockReservation.findUnique({
        where: { id: reservationId },
        include: { lines: true }
      });
      if (!reservation) {
        throw new NotFoundException({
          code: 'STOCK_RESERVATION_NOT_FOUND',
          message: 'Réservation de stock introuvable.'
        });
      }
      if (reservation.status === 'consumed') {
        return { reservation, consumed: false };
      }
      if (reservation.status === 'released') {
        throw new ConflictException({
          code: 'RESERVATION_ALREADY_RELEASED',
          message: 'Impossible de déstocker une réservation déjà libérée.'
        });
      }

      const sortedLines = [...reservation.lines].sort((a, b) =>
        `${a.variantId}:${a.locationId}`.localeCompare(`${b.variantId}:${b.locationId}`)
      );

      for (const line of sortedLines) {
        if (line.status !== 'active') continue;
        const qty = Number(line.quantity);
        await this.applyMovementTx(tx, {
          variantId: line.variantId,
          locationId: line.locationId,
          movementType: 'delivery_out',
          deltaPhysical: -qty,
          deltaReserved: -qty,
          reason: `Déstockage définitif livraison commande ${reservation.orderId}`,
          sourceType: 'delivery_mission',
          sourceId: deliveryIdempotencyKey,
          idempotencyKey: `delivery_out:${deliveryIdempotencyKey}:${line.id}`,
          actorId: actor.userId,
          correlationId,
          allowNegativePhysical: reservation.isBackorderOverride
        });
      }

      await tx.reservationLine.updateMany({
        where: { reservationId, status: 'active' },
        data: { status: 'consumed' }
      });

      const updated = await tx.stockReservation.update({
        where: { id: reservationId },
        data: { status: 'consumed' },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'stocks.delivery_consumed',
          entityType: 'stock_reservation',
          entityId: reservationId,
          afterState: { orderId: reservation.orderId, deliveryIdempotencyKey },
          correlationId
        },
        tx
      );

      return { reservation: updated, consumed: true };
  }

  /**
   * Primitives internes : écriture atomique mouvement + projection balance sous verrou.
   */
  async applyMovementTx(
    tx: Prisma.TransactionClient,
    input: ApplyMovementInput
  ): Promise<StockMovement> {
    if (input.idempotencyKey) {
      const existing = await tx.stockMovement.findUnique({
        where: { idempotencyKey: input.idempotencyKey }
      });
      if (existing) {
        return existing;
      }
    }

    const variant = await tx.productVariant.findUnique({ where: { id: input.variantId } });
    if (!variant) {
      throw new NotFoundException({
        code: 'PRODUCT_VARIANT_NOT_FOUND',
        message: 'Variante produit introuvable.'
      });
    }
    assertValidQuantityForUnit(Math.abs(input.deltaPhysical), variant.isIndivisible);
    assertValidQuantityForUnit(Math.abs(input.deltaReserved), variant.isIndivisible);

    const balance = await this.lockOrInitBalanceTx(tx, input.variantId, input.locationId);
    const nextPhysical = roundStockQty(balance.physicalQty + input.deltaPhysical);
    const nextReserved = roundStockQty(balance.reservedQty + input.deltaReserved);

    if (!input.allowNegativePhysical && nextPhysical < 0) {
      throw new ConflictException({
        code: 'NEGATIVE_STOCK_FORBIDDEN',
        message: `Le mouvement ferait passer le stock physique en négatif (${nextPhysical}).`
      });
    }
    if (nextReserved < 0) {
      throw new ConflictException({
        code: 'NEGATIVE_RESERVED_STOCK_FORBIDDEN',
        message: 'Le stock réservé ne peut pas devenir négatif.'
      });
    }

    const movement = await tx.stockMovement.create({
      data: {
        variantId: input.variantId,
        locationId: input.locationId,
        movementType: input.movementType,
        deltaPhysical: input.deltaPhysical,
        deltaReserved: input.deltaReserved,
        reason: input.reason.trim(),
        sourceType: input.sourceType ?? null,
        sourceId: input.sourceId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        actorId: input.actorId ?? null,
        correlationId: input.correlationId
      }
    });

    await tx.stockBalance.update({
      where: { id: balance.id },
      data: {
        physicalQty: nextPhysical,
        reservedQty: nextReserved,
        version: { increment: 1 }
      }
    });

    const threshold = variant.lowStockThreshold !== null ? Number(variant.lowStockThreshold) : null;
    const nextAvailable = roundStockQty(nextPhysical - nextReserved);
    if (threshold !== null && nextAvailable <= threshold) {
      await this.outbox.enqueue(
        {
          aggregateType: 'stock_balance',
          aggregateId: balance.id,
          eventType: 'stock.low_threshold_reached',
          payload: {
            variantId: input.variantId,
            locationId: input.locationId,
            availableQty: nextAvailable,
            threshold
          },
          correlationId: input.correlationId
        },
        tx
      );
    }

    return movement;
  }

  /**
   * Réconciliation du grand livre append-only contre stock_balance (US-04.01, Doc 08 §6.4).
   */
  async reconcileBalances(): Promise<{
    isConsistent: boolean;
    checkedCount: number;
    drifts: Array<{
      variantId: string;
      locationId: string;
      balancePhysical: number;
      ledgerPhysical: number;
      balanceReserved: number;
      ledgerReserved: number;
    }>;
  }> {
    const [balances, movements] = await Promise.all([
      this.prisma.stockBalance.findMany(),
      this.prisma.stockMovement.findMany({
        select: { variantId: true, locationId: true, deltaPhysical: true, deltaReserved: true }
      })
    ]);

    const ledgerMap = new Map<string, { physical: number; reserved: number }>();
    for (const m of movements) {
      const key = `${m.variantId}:${m.locationId}`;
      const acc = ledgerMap.get(key) ?? { physical: 0, reserved: 0 };
      acc.physical = roundStockQty(acc.physical + Number(m.deltaPhysical));
      acc.reserved = roundStockQty(acc.reserved + Number(m.deltaReserved));
      ledgerMap.set(key, acc);
    }

    const drifts = [];
    for (const b of balances) {
      const key = `${b.variantId}:${b.locationId}`;
      const expected = ledgerMap.get(key) ?? { physical: 0, reserved: 0 };
      const bPhys = roundStockQty(Number(b.physicalQty));
      const bRes = roundStockQty(Number(b.reservedQty));
      if (bPhys !== expected.physical || bRes !== expected.reserved) {
        drifts.push({
          variantId: b.variantId,
          locationId: b.locationId,
          balancePhysical: bPhys,
          ledgerPhysical: expected.physical,
          balanceReserved: bRes,
          ledgerReserved: expected.reserved
        });
      }
    }

    return {
      isConsistent: drifts.length === 0,
      checkedCount: balances.length,
      drifts
    };
  }

  private async lockOrInitBalanceTx(
    tx: Prisma.TransactionClient,
    variantId: string,
    locationId: string
  ): Promise<{ id: string; physicalQty: number; reservedQty: number; version: number }> {
    await tx.stockBalance.upsert({
      where: { variantId_locationId: { variantId, locationId } },
      create: { variantId, locationId, physicalQty: 0, reservedQty: 0, version: 1 },
      update: {}
    });

    const locked = await tx.$queryRaw<LockedBalanceRow[]>`
      SELECT id, variant_id, location_id, physical_qty, reserved_qty, version
      FROM stock_balance
      WHERE variant_id = ${variantId}::uuid AND location_id = ${locationId}::uuid
      FOR UPDATE
    `;

    const row = locked[0];
    if (!row) {
      throw new NotFoundException({
        code: 'STOCK_BALANCE_NOT_FOUND',
        message: 'Impossible de verrouiller le solde de stock.'
      });
    }

    return {
      id: row.id,
      physicalQty: Number(row.physical_qty),
      reservedQty: Number(row.reserved_qty),
      version: row.version
    };
  }
}
