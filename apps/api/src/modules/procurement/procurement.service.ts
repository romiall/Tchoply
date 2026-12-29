import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { PurchaseOrderStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { NumberingService } from '../settings/numbering.service';
import {
  assertValidQuantityForUnit,
  roundStockQty,
  StockLedgerService
} from '../stocks/stock-ledger.service';
import type {
  CreatePurchaseOrderDto,
  CreateSupplierDto,
  ReceivePurchaseOrderDto
} from './procurement.dto';

/**
 * Module Phase 2 M16_PROCUREMENT — Fournisseurs, Bons de Commande & Réceptions Stock (ADR-0012).
 * Désactivé par défaut ; toute réception écrit atomiquement dans le grand livre stock (`purchase_receipt`).
 */
@Injectable()
export class ProcurementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly stockLedger: StockLedgerService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M16_PROCUREMENT' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Achats et fournisseurs (M16_PROCUREMENT) n’est pas activé sur cette instance.'
      });
    }
  }

  async listSuppliers() {
    await this.assertModuleEnabled();
    return this.prisma.supplier.findMany({ orderBy: { name: 'asc' } });
  }

  async createSupplier(dto: CreateSupplierDto, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.supplier.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'SUPPLIER_CODE_EXISTS',
        message: `Un fournisseur avec le code "${code}" existe déjà.`
      });
    }
    const profile = await this.prisma.companyProfile.findUnique({
      where: { singletonKey: 'default' }
    });

    const supplier = await this.prisma.supplier.create({
      data: {
        code,
        name: dto.name.trim(),
        contactName: dto.contactName?.trim() ?? null,
        phone: dto.phone?.trim() ?? null,
        email: dto.email?.trim().toLowerCase() ?? null,
        address: dto.address?.trim() ?? null,
        currencyCode: (dto.currencyCode ?? profile?.currencyCode ?? 'XXX').toUpperCase(),
        paymentTermsDays: dto.paymentTermsDays ?? 0,
        notes: dto.notes?.trim() ?? null
      }
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'procurement.supplier_created',
      entityType: 'supplier',
      entityId: supplier.id,
      afterState: { code: supplier.code, name: supplier.name },
      correlationId
    });
    return supplier;
  }

  async listPurchaseOrders(status?: PurchaseOrderStatus) {
    await this.assertModuleEnabled();
    const orders = await this.prisma.purchaseOrder.findMany({
      where: status ? { status } : undefined,
      include: {
        supplier: { select: { id: true, code: true, name: true } },
        lines: true
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    return orders.map((po) => ({
      ...po,
      exchangeRateToBase: Number(po.exchangeRateToBase),
      lines: po.lines.map((l) => ({
        ...l,
        orderedQty: Number(l.orderedQty),
        receivedQty: Number(l.receivedQty)
      }))
    }));
  }

  async createPurchaseOrder(
    dto: CreatePurchaseOrderDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const [supplier, location, profile] = await Promise.all([
      this.prisma.supplier.findUnique({ where: { id: dto.supplierId } }),
      this.prisma.stockLocation.findUnique({ where: { id: dto.destinationLocationId } }),
      this.prisma.companyProfile.findUnique({ where: { singletonKey: 'default' } })
    ]);
    if (!supplier || supplier.status !== 'active') {
      throw new NotFoundException({ code: 'SUPPLIER_NOT_FOUND', message: 'Fournisseur introuvable ou archivé.' });
    }
    if (!location || location.status !== 'active') {
      throw new NotFoundException({ code: 'LOCATION_NOT_FOUND', message: 'Emplacement de destination introuvable.' });
    }

    const currencyCode = (dto.currencyCode ?? supplier.currencyCode ?? profile?.currencyCode ?? 'XXX').toUpperCase();
    const currencyExponent = dto.currencyExponent ?? profile?.currencyExponent ?? 0;

    return this.prisma.$transaction(async (tx) => {
      const preparedLines: Array<{
        variantId: string;
        skuSnapshot: string;
        productNameSnapshot: string;
        orderedQty: number;
        unitCostMinor: number;
        lineTotalMinor: number;
      }> = [];

      let subtotalMinor = 0;
      for (const item of dto.lines) {
        const variant = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          include: { product: true }
        });
        if (!variant) {
          throw new NotFoundException({
            code: 'VARIANT_NOT_FOUND',
            message: `Variante introuvable (${item.variantId}).`
          });
        }
        assertValidQuantityForUnit(item.orderedQty, variant.isIndivisible);
        const lineTotalMinor = Math.round(item.orderedQty * item.unitCostMinor);
        subtotalMinor += lineTotalMinor;
        preparedLines.push({
          variantId: variant.id,
          skuSnapshot: variant.sku,
          productNameSnapshot: variant.product.name,
          orderedQty: item.orderedQty,
          unitCostMinor: item.unitCostMinor,
          lineTotalMinor
        });
      }

      const poNumber = await this.numbering.allocateNextNumber('purchase_order', tx);
      const po = await tx.purchaseOrder.create({
        data: {
          poNumber,
          supplierId: supplier.id,
          destinationLocationId: location.id,
          status: 'draft',
          currencyCode,
          currencyExponent,
          exchangeRateToBase: dto.exchangeRateToBase ?? 1,
          subtotalMinor,
          totalMinor: subtotalMinor,
          expectedDeliveryAt: dto.expectedDeliveryAt ? new Date(dto.expectedDeliveryAt) : null,
          notes: dto.notes?.trim() ?? null,
          createdById: actor.userId,
          lines: { create: preparedLines }
        },
        include: { supplier: true, lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'procurement.po_created',
          entityType: 'purchase_order',
          entityId: po.id,
          afterState: { poNumber: po.poNumber, totalMinor: po.totalMinor, lineCount: preparedLines.length },
          correlationId
        },
        tx
      );

      return po;
    });
  }

  async markOrdered(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) {
      throw new NotFoundException({ code: 'PO_NOT_FOUND', message: 'Bon de commande fournisseur introuvable.' });
    }
    if (po.status !== 'draft') {
      throw new ConflictException({
        code: 'PO_INVALID_STATE',
        message: 'Seul un bon de commande en brouillon peut être envoyé au fournisseur.'
      });
    }
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'ordered', orderedAt: new Date(), version: { increment: 1 } },
      include: { supplier: true, lines: true }
    });
    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'procurement.po_ordered',
      entityType: 'purchase_order',
      entityId: po.id,
      afterState: { status: 'ordered' },
      correlationId
    });
    return updated;
  }

  /**
   * Réception partielle ou totale d'un bon de commande fournisseur :
   * inscrit chaque ligne reçue dans le grand livre stock (`purchase_receipt`) de façon atomique (ADR-0009 / ADR-0012).
   */
  async receivePurchaseOrder(
    id: string,
    dto: ReceivePurchaseOrderDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    return this.prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({
        where: { id },
        include: { lines: true }
      });
      if (!po) {
        throw new NotFoundException({ code: 'PO_NOT_FOUND', message: 'Bon de commande fournisseur introuvable.' });
      }
      if (po.status !== 'ordered' && po.status !== 'partially_received') {
        throw new ConflictException({
          code: 'PO_NOT_RECEIVABLE',
          message: `Impossible de réceptionner un bon de commande en statut "${po.status}".`
        });
      }

      const lineById = new Map(po.lines.map((l) => [l.id, l]));
      const updatedReceived = new Map<string, number>();

      for (const item of dto.lines) {
        const line = lineById.get(item.lineId);
        if (!line) {
          throw new BadRequestException({
            code: 'PO_LINE_NOT_FOUND',
            message: `Ligne d’achat introuvable (${item.lineId}).`
          });
        }
        const remaining = roundStockQty(Number(line.orderedQty) - Number(line.receivedQty));
        if (item.quantityReceived > remaining) {
          throw new BadRequestException({
            code: 'PO_OVER_RECEIPT_FORBIDDEN',
            message: `Réception supérieure au reliquat pour ${line.skuSnapshot} (reliquat=${remaining}, demandé=${item.quantityReceived}).`
          });
        }

        const newReceived = roundStockQty(Number(line.receivedQty) + item.quantityReceived);
        updatedReceived.set(line.id, newReceived);

        await tx.purchaseOrderLine.update({
          where: { id: line.id },
          data: { receivedQty: newReceived }
        });

        await this.stockLedger.applyMovementTx(tx, {
          variantId: line.variantId,
          locationId: po.destinationLocationId,
          movementType: 'purchase_receipt',
          deltaPhysical: item.quantityReceived,
          deltaReserved: 0,
          reason: dto.reason?.trim() || `Réception fournisseur ${po.poNumber}`,
          sourceType: 'purchase_order',
          sourceId: po.id,
          actorId: actor.userId,
          correlationId
        });

        if (dto.updateCatalogCost) {
          await tx.productPrice.create({
            data: {
              variantId: line.variantId,
              priceType: 'cost',
              amountMinor: line.unitCostMinor,
              currencyCode: po.currencyCode,
              currencyExponent: po.currencyExponent,
              createdById: actor.userId
            }
          });
        }
      }

      const allReceived = po.lines.every((l) => {
        const finalQty = updatedReceived.get(l.id) ?? Number(l.receivedQty);
        return finalQty >= Number(l.orderedQty);
      });

      const nextStatus: PurchaseOrderStatus = allReceived ? 'received' : 'partially_received';
      const updatedPo = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: nextStatus,
          ...(allReceived ? { receivedAt: new Date() } : {}),
          version: { increment: 1 }
        },
        include: { supplier: true, lines: true }
      });

      await this.audit.record(
        {
          actorType: 'user',
          actorId: actor.userId,
          action: 'procurement.po_received',
          entityType: 'purchase_order',
          entityId: po.id,
          afterState: { poNumber: po.poNumber, status: nextStatus, receivedLines: dto.lines.length },
          correlationId
        },
        tx
      );

      await this.outbox.enqueue(
        {
          aggregateType: 'purchase_order',
          aggregateId: po.id,
          eventType: 'procurement.po_received',
          payload: { poId: po.id, poNumber: po.poNumber, status: nextStatus },
          correlationId
        },
        tx
      );

      return updatedPo;
    });
  }

  async cancelPurchaseOrder(id: string, actor: AuthenticatedActor, correlationId: string) {
    await this.assertModuleEnabled();
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) {
      throw new NotFoundException({ code: 'PO_NOT_FOUND', message: 'Bon de commande fournisseur introuvable.' });
    }
    if (po.status !== 'draft' && po.status !== 'ordered') {
      throw new ConflictException({
        code: 'PO_CANCEL_FORBIDDEN',
        message: 'Un bon de commande déjà réceptionné (partiellement ou totalement) ne peut plus être annulé.'
      });
    }
    const cancelled = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'cancelled', version: { increment: 1 } }
    });
    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'procurement.po_cancelled',
      entityType: 'purchase_order',
      entityId: po.id,
      afterState: { status: 'cancelled' },
      correlationId
    });
    return cancelled;
  }
}
