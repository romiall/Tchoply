import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { NumberingService } from '../settings/numbering.service';
import { StockLedgerService, roundStockQty } from './stock-ledger.service';
import type { CreateInventoryCountDto } from './stocks.dto';

/**
 * Cycle d'inventaire contrôlé (US-04.03, Workflows §10.3, QA-WF-18) :
 * draft -> submitted -> approved | rejected.
 * Aucun écart ne modifie stock_balance avant approbation par un acteur autorisé.
 */
@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedgerService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService
  ) {}

  async listInventories(locationId?: string) {
    return this.prisma.inventoryCount.findMany({
      where: locationId ? { locationId } : undefined,
      include: {
        location: { select: { code: true, label: true } },
        lines: { include: { variant: { select: { sku: true, label: true } } } }
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
  }

  async createDraft(
    dto: CreateInventoryCountDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    return this.prisma.$transaction(async (tx) => {
      const location = await tx.stockLocation.findUnique({ where: { id: dto.locationId } });
      if (!location) {
        throw new NotFoundException({
          code: 'STOCK_LOCATION_NOT_FOUND',
          message: 'Emplacement de stock introuvable.'
        });
      }

      const reference = await this.numbering.allocateNextNumber('inventory_count', tx);

      const lineData = [];
      for (const line of dto.lines) {
        const balance = await tx.stockBalance.findUnique({
          where: {
            variantId_locationId: {
              variantId: line.variantId,
              locationId: dto.locationId
            }
          }
        });
        const systemQty = balance ? Number(balance.physicalQty) : 0;
        const discrepancyQty = roundStockQty(line.countedQty - systemQty);
        lineData.push({
          variantId: line.variantId,
          systemQty,
          countedQty: line.countedQty,
          discrepancyQty,
          reason: line.reason?.trim() ?? null
        });
      }

      const count = await tx.inventoryCount.create({
        data: {
          locationId: dto.locationId,
          reference,
          status: 'draft',
          notes: dto.notes?.trim() ?? null,
          createdById: actor.userId,
          lines: { create: lineData }
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'stocks.inventory_draft_created',
          entityType: 'inventory_count',
          entityId: count.id,
          afterState: { reference: count.reference, lineCount: lineData.length },
          correlationId
        },
        tx
      );

      return count;
    });
  }

  async submit(inventoryId: string, actor: AuthenticatedActor, correlationId: string) {
    const existing = await this.prisma.inventoryCount.findUnique({ where: { id: inventoryId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'INVENTORY_COUNT_NOT_FOUND',
        message: 'Inventaire introuvable.'
      });
    }
    if (existing.status !== 'draft') {
      throw new ConflictException({
        code: 'INVENTORY_INVALID_TRANSITION',
        message: `Impossible de soumettre un inventaire en état ${existing.status}.`
      });
    }

    // Soumission pure : aucune modification de stock_balance avant approbation (QA-WF-18).
    const updated = await this.prisma.inventoryCount.update({
      where: { id: inventoryId },
      data: { status: 'submitted', submittedAt: new Date() },
      include: { lines: true }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'stocks.inventory_submitted',
      entityType: 'inventory_count',
      entityId: inventoryId,
      beforeState: { status: 'draft' },
      afterState: { status: 'submitted' },
      correlationId
    });

    return updated;
  }

  async approve(inventoryId: string, actor: AuthenticatedActor, correlationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.inventoryCount.findUnique({
        where: { id: inventoryId },
        include: { lines: true }
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'INVENTORY_COUNT_NOT_FOUND',
          message: 'Inventaire introuvable.'
        });
      }
      if (existing.status !== 'submitted') {
        throw new ConflictException({
          code: 'INVENTORY_INVALID_TRANSITION',
          message: `Seul un inventaire soumis peut être approuvé (état actuel : ${existing.status}).`
        });
      }

      const sortedLines = [...existing.lines].sort((a, b) =>
        a.variantId.localeCompare(b.variantId)
      );

      let adjustmentsCount = 0;
      for (const line of sortedLines) {
        const delta = roundStockQty(Number(line.discrepancyQty));
        if (delta === 0) continue;

        await this.ledger.applyMovementTx(tx, {
          variantId: line.variantId,
          locationId: existing.locationId,
          movementType: 'adjustment',
          deltaPhysical: delta,
          deltaReserved: 0,
          reason:
            line.reason ??
            `Ajustement suite à approbation inventaire ${existing.reference}`,
          sourceType: 'inventory_count',
          sourceId: existing.id,
          idempotencyKey: `inventory_approve:${existing.id}:${line.id}`,
          actorId: actor.userId,
          correlationId,
          allowNegativePhysical: false
        });
        adjustmentsCount += 1;
      }

      const updated = await tx.inventoryCount.update({
        where: { id: inventoryId },
        data: {
          status: 'approved',
          approvedById: actor.userId,
          approvedAt: new Date()
        },
        include: { lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'stocks.inventory_approved',
          entityType: 'inventory_count',
          entityId: inventoryId,
          beforeState: { status: 'submitted' },
          afterState: { status: 'approved', adjustmentsCount },
          correlationId
        },
        tx
      );

      return updated;
    });
  }

  async reject(
    inventoryId: string,
    reason: string,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException({
        code: 'REJECTION_REASON_REQUIRED',
        message: 'Un motif est obligatoire pour rejeter un inventaire.'
      });
    }

    const existing = await this.prisma.inventoryCount.findUnique({ where: { id: inventoryId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'INVENTORY_COUNT_NOT_FOUND',
        message: 'Inventaire introuvable.'
      });
    }
    if (existing.status !== 'submitted') {
      throw new ConflictException({
        code: 'INVENTORY_INVALID_TRANSITION',
        message: `Seul un inventaire soumis peut être rejeté (état actuel : ${existing.status}).`
      });
    }

    const updated = await this.prisma.inventoryCount.update({
      where: { id: inventoryId },
      data: {
        status: 'rejected',
        rejectionReason: reason.trim()
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'stocks.inventory_rejected',
      entityType: 'inventory_count',
      entityId: inventoryId,
      beforeState: { status: 'submitted' },
      afterState: { status: 'rejected' },
      reason: reason.trim(),
      correlationId
    });

    return updated;
  }
}
