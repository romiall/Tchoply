import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { OrderStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  ConfirmOrderDto,
  CreateOrderDraftDto,
  CreateOrderReturnDto,
  ModifyConfirmedOrderDto,
  OrderReasonDto,
  ProcessOrderReturnDto,
  UpdateOrderDraftDto
} from './orders.dto';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @RequirePermissions('orders:view:all', 'orders:view:assigned_only')
  @ApiOperation({ summary: 'Lister les commandes selon la portée RBAC' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'contactId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  listOrders(
    @CurrentActor() actor: AuthenticatedActor,
    @Query('status') status?: OrderStatus,
    @Query('contactId') contactId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ) {
    return this.orders.listOrders(
      {
        status,
        contactId,
        page: page ? Number(page) : undefined,
        pageSize: pageSize ? Number(pageSize) : undefined
      },
      actor
    );
  }

  @Post()
  @RequirePermissions('orders:create:all')
  @ApiOperation({ summary: 'Créer un brouillon de commande calculé côté serveur' })
  createDraft(
    @Body() dto: CreateOrderDraftDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.createDraft(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get(':id')
  @RequirePermissions('orders:view:all', 'orders:view:assigned_only')
  @ApiOperation({ summary: 'Consulter le détail, les snapshots et les transitions d’une commande' })
  getOrder(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.orders.getOrder(id, actor);
  }

  @Patch(':id')
  @RequirePermissions('orders:create:all')
  @ApiOperation({ summary: 'Modifier un brouillon (recalcul serveur et nouvelle révision)' })
  updateDraft(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateOrderDraftDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.updateDraft(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/present-summary')
  @RequirePermissions('orders:create:all')
  @ApiOperation({ summary: 'Passer la commande en attente de confirmation avec récapitulatif figé' })
  presentSummary(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.presentSummary(id, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/confirm')
  @RequirePermissions('orders:confirm:all')
  @ApiOperation({ summary: 'Confirmation atomique idempotente (tarifs live, stock verrouillé, numéro)' })
  confirmOrder(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ConfirmOrderDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.confirmOrder(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/prepare')
  @RequirePermissions('orders:prepare:assigned_only', 'orders:confirm:all')
  @ApiOperation({ summary: 'Passer une commande confirmée en préparation stock (preparing)' })
  startPreparation(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.advancePreparation(id, 'preparing', actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/ready')
  @RequirePermissions('orders:prepare:assigned_only', 'orders:confirm:all')
  @ApiOperation({ summary: 'Marquer une commande préparée et prête à livrer (ready)' })
  markReady(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.advancePreparation(id, 'ready', actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/modify')
  @RequirePermissions('orders:confirm:all')
  @ApiOperation({ summary: 'Modifier une commande confirmée avant sortie avec delta stock atomique' })
  modifyConfirmed(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ModifyConfirmedOrderDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.modifyConfirmedOrder(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/cancel')
  @RequirePermissions('orders:cancel:all')
  @ApiOperation({ summary: 'Annuler une commande avant livraison et libérer sa réservation une seule fois' })
  cancelOrder(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: OrderReasonDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.cancelOrder(id, dto.reason, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/returns')
  @RequirePermissions('orders:cancel:all', 'stocks:entry:all')
  @ApiOperation({ summary: 'Ouvrir un dossier de retour post-livraison (order_return)' })
  createReturn(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateOrderReturnDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.createReturn(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('returns/:returnId/process')
  @RequirePermissions('stocks:approve:all', 'orders:cancel:all')
  @ApiOperation({ summary: 'Contrôler et traiter un retour (remise en stock si revendable et approuvé)' })
  processReturn(
    @Param('returnId', new ParseUUIDPipe()) returnId: string,
    @Body() dto: ProcessOrderReturnDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.orders.processReturn(returnId, dto, actor, req.correlationId ?? 'unknown');
  }
}
