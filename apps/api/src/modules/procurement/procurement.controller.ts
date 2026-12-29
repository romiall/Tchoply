import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { PurchaseOrderStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  CreatePurchaseOrderDto,
  CreateSupplierDto,
  ReceivePurchaseOrderDto
} from './procurement.dto';
import { ProcurementService } from './procurement.service';

@ApiTags('procurement')
@Controller('procurement')
export class ProcurementController {
  constructor(private readonly procurement: ProcurementService) {}

  @Get('suppliers')
  @RequirePermissions('procurement:view:all')
  @ApiOperation({ summary: 'Lister les fournisseurs de l’instance (Phase 2 — M16_PROCUREMENT)' })
  listSuppliers() {
    return this.procurement.listSuppliers();
  }

  @Post('suppliers')
  @RequirePermissions('procurement:manage:all')
  @ApiOperation({ summary: 'Créer une fiche fournisseur' })
  createSupplier(
    @Body() dto: CreateSupplierDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.procurement.createSupplier(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('purchase-orders')
  @RequirePermissions('procurement:view:all')
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'Lister les bons de commande fournisseur' })
  listPurchaseOrders(@Query('status') status?: PurchaseOrderStatus) {
    return this.procurement.listPurchaseOrders(status);
  }

  @Post('purchase-orders')
  @RequirePermissions('procurement:manage:all')
  @ApiOperation({ summary: 'Créer un bon de commande fournisseur en brouillon' })
  createPurchaseOrder(
    @Body() dto: CreatePurchaseOrderDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.procurement.createPurchaseOrder(dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('purchase-orders/:id/order')
  @RequirePermissions('procurement:manage:all')
  @ApiOperation({ summary: 'Valider et émettre un bon de commande auprès du fournisseur' })
  markOrdered(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.procurement.markOrdered(id, actor, req.correlationId ?? 'unknown');
  }

  @Post('purchase-orders/:id/receive')
  @RequirePermissions('procurement:manage:all')
  @ApiOperation({ summary: 'Réceptionner des marchandises et alimenter atomiquement le grand livre stock' })
  receive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceivePurchaseOrderDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.procurement.receivePurchaseOrder(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('purchase-orders/:id/cancel')
  @RequirePermissions('procurement:manage:all')
  @ApiOperation({ summary: 'Annuler un bon de commande non encore réceptionné' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.procurement.cancelPurchaseOrder(id, actor, req.correlationId ?? 'unknown');
  }
}
