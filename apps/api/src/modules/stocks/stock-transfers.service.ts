import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import type { StockTransferStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { NumberingService } from '../settings/numbering.service';
import {
  assertValidQuantityForUnit,
  roundStockQty,
  StockLedgerService
} from './stock-ledger.service';
import type { CreateStockTransferDto } from './stocks.dto';

/**
 * Module Phase 2 M05_TRANSFERS — Multi-Entrepôts & Transferts inter-sites (ADR-0009 / ADR-0012).
 * Conserve l'invariant absolu SUM(stock_movement) == stock_balance sur tous les emplacements.
 */
@Injectable()
export class StockTransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly ledger: StockLedgerService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M05_TRANSFERS' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Multi-entrepôts et transferts (M05_TRANSFERS) n’est pas activé sur cette instance.'
      });
    }
  }

  async listTransfers(status?: StockTransferStatus) {
    await this.assertModuleEnabled();
    const transfers = await this.prisma.stockTransfer.findMany({
      where: status ? { status } : undefined,
      include: { lines: true },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
    return transfers.map((t) => ({
      ...t,
      lines: t.lines.map((l) => ({ ...l, quantity: Number(l.quantity) }))
    }));
  }

  async createTransfer(
    dto: CreateStockTransferDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    if (dto.sourceLocationId === dto.destinationLocationId) {
      throw new BadRequestException({
        code: 'TRANSFER_SAME_LOCATION',
        message: 'Les emplacements source et destination doivent être différents.'
      });
    }
    const [src, dst] = await Promise.all([
      this.prisma.stockLocation.findUnique({ where: { id: dto.sourceLocationId } }),
      this.prisma.stockLocation.findUnique({ where: { id: dto.destinationLocationId } })
    ]);
    if (!src || src.status !== 'active' || !dst || dst.status !== 'active') {
      throw new NotFoundException({
        code: 'TRANSFER_LOCATION_NOT_FOUND',
        message: 'Emplacement source ou destination introuvable ou archivé.'
      });
    }

    return this.prisma.$transaction(async (tx) => {
      for (const item of dto.lines) {
        const variant = await tx.productVariant.findUnique({ where: { id: item.variantId } });
        if (!variant) {
          throw new NotFoundException({
            code: 'VARIANT_NOT_FOUND',
            message: `Variante introuvable (${item.variantId}).`
          });
        }
        assertValidQuantityForUnit(item.quantity, variant.isIndivisible);
      }

      const transferNumber = await this.numbering.allocateNextNumber('stock_transfer', tx);
      const transfer = await tx.stockTransfer.create({
        data: {
          transferNumber,
          sourceLocationId: src.id,
          destinationLocationId: dst.id,
          status: 'draft',
          reason: dto.reason.trim(),
          createdById: actor.userId,
          lines: {
            create: dto.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity }))
          }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'stocks.transfer_created',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          afterState: { transferNumber, source: src.code, destination: dst.code },
          correlationId
        },
        tx
      );
      return transfer;
    });
  }

  /**
   * Expédition (draft -> in_transit) : vérifie que le stock DISPONIBLE (non réservé) couvre
   * chaque ligne sur l'emplacement source puis inscrit `transfer_out` (-qty).
   */
  async dispatchTransfer(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.stockTransfer.findUnique({
        where: { id },
        include: { lines: true }
      });
      if (!transfer) {
        throw new NotFoundException({ code: 'TRANSFER_NOT_FOUND', message: 'Transfert introuvable.' });
      }
      if (transfer.status !== 'draft') {
        throw new ConflictException({
          code: 'TRANSFER_INVALID_STATE',
          message: 'Seul un transfert en brouillon peut être expédié.'
        });
      }

      for (const line of transfer.lines) {
        const qty = Number(line.quantity);
        const bal = await tx.stockBalance.findUnique({
          where: {
            variantId_locationId: {
              variantId: line.variantId,
              locationId: transfer.sourceLocationId
            }
          }
        });
        const available = bal
          ? roundStockQty(Number(bal.physicalQty) - Number(bal.reservedQty))
          : 0;
        if (available < qty) {
          throw new UnprocessableEntityException({
            code: 'TRANSFER_INSUFFICIENT_AVAILABLE_STOCK',
            message: `Stock disponible insuffisant sur l’entrepôt source (disponible=${available}, demandé=${qty}).`
          });
        }

        await this.ledger.applyMovementTx(tx, {
          variantId: line.variantId,
          locationId: transfer.sourceLocationId,
          movementType: 'transfer_out',
          deltaPhysical: -qty,
          deltaReserved: 0,
          reason: `Expédition transfert ${transfer.transferNumber} — ${transfer.reason}`,
          sourceType: 'stock_transfer',
          sourceId: transfer.id,
          actorId: actor.userId,
          correlationId
        });
      }

      const updated = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: {
          status: 'in_transit',
          dispatchedById: actor.userId,
          dispatchedAt: new Date(),
          version: { increment: 1 }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'stocks.transfer_dispatched',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          afterState: { status: 'in_transit' },
          correlationId
        },
        tx
      );
      return updated;
    });
  }

  /**
   * Réception (in_transit -> received) : inscrit `transfer_in` (+qty) sur l'emplacement destination.
   */
  async receiveTransfer(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.stockTransfer.findUnique({
        where: { id },
        include: { lines: true }
      });
      if (!transfer) {
        throw new NotFoundException({ code: 'TRANSFER_NOT_FOUND', message: 'Transfert introuvable.' });
      }
      if (transfer.status !== 'in_transit') {
        throw new ConflictException({
          code: 'TRANSFER_INVALID_STATE',
          message: 'Seul un transfert en transit peut être réceptionné.'
        });
      }

      for (const line of transfer.lines) {
        await this.ledger.applyMovementTx(tx, {
          variantId: line.variantId,
          locationId: transfer.destinationLocationId,
          movementType: 'transfer_in',
          deltaPhysical: Number(line.quantity),
          deltaReserved: 0,
          reason: `Réception transfert ${transfer.transferNumber} — ${transfer.reason}`,
          sourceType: 'stock_transfer',
          sourceId: transfer.id,
          actorId: actor.userId,
          correlationId
        });
      }

      const updated = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: {
          status: 'received',
          receivedById: actor.userId,
          receivedAt: new Date(),
          version: { increment: 1 }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'stocks.transfer_received',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          afterState: { status: 'received' },
          correlationId
        },
        tx
      );

      await this.outbox.enqueue(
        {
          aggregateType: 'stock_transfer',
          aggregateId: transfer.id,
          eventType: 'stocks.transfer_received',
          payload: { transferId: transfer.id, transferNumber: transfer.transferNumber },
          correlationId
        },
        tx
      );
      return updated;
    });
  }

  /**
   * Annulation d'un transfert : si en transit, rétablit le stock sur la source par mouvement compensatoire `transfer_in`.
   */
  async cancelTransfer(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    return this.prisma.$transaction(async (tx) => {
      const transfer = await tx.stockTransfer.findUnique({
        where: { id },
        include: { lines: true }
      });
      if (!transfer) {
        throw new NotFoundException({ code: 'TRANSFER_NOT_FOUND', message: 'Transfert introuvable.' });
      }
      if (transfer.status === 'received' || transfer.status === 'cancelled') {
        throw new ConflictException({
          code: 'TRANSFER_CANCEL_FORBIDDEN',
          message: 'Un transfert déjà réceptionné ou annulé ne peut plus être annulé.'
        });
      }

      if (transfer.status === 'in_transit') {
        for (const line of transfer.lines) {
          await this.ledger.applyMovementTx(tx, {
            variantId: line.variantId,
            locationId: transfer.sourceLocationId,
            movementType: 'transfer_in',
            deltaPhysical: Number(line.quantity),
            deltaReserved: 0,
            reason: `Annulation transfert en transit ${transfer.transferNumber} (retour source)`,
            sourceType: 'stock_transfer_cancel',
            sourceId: transfer.id,
            actorId: actor.userId,
            correlationId
          });
        }
      }

      const updated = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: { status: 'cancelled', version: { increment: 1 } }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'stocks.transfer_cancelled',
          entityType: 'stock_transfer',
          entityId: transfer.id,
          afterState: { previousStatus: transfer.status, status: 'cancelled' },
          correlationId
        },
        tx
      );
      return updated;
    });
  }
}
