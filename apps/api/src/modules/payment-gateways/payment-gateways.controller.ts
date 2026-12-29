import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { PaymentLinkStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { CreatePaymentLinkDto, UpsertPaymentGatewayConfigDto } from './payment-gateways.dto';
import { PaymentGatewaysService } from './payment-gateways.service';

@ApiTags('payment-gateways')
@Controller('payment-gateways')
export class PaymentGatewaysController {
  constructor(private readonly gateways: PaymentGatewaysService) {}

  @Get('configs')
  @RequirePermissions('payments:gateways:manage', 'finances:view:all')
  @ApiOperation({ summary: 'Lister les passerelles de paiement configurées (Phase 2 — M12_PAYMENT_GATEWAYS)' })
  listConfigs() {
    return this.gateways.listConfigs();
  }

  @Put('configs')
  @RequirePermissions('payments:gateways:manage')
  @ApiOperation({ summary: 'Créer ou mettre à jour une configuration de passerelle de paiement (secretRef uniquement)' })
  upsertConfig(
    @Body() dto: UpsertPaymentGatewayConfigDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.gateways.upsertConfig(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('links')
  @RequirePermissions('payments:gateways:manage', 'finances:view:all')
  @ApiQuery({ name: 'orderId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'Lister les liens de règlement générés' })
  listLinks(
    @Query('orderId') orderId?: string,
    @Query('status') status?: PaymentLinkStatus
  ) {
    return this.gateways.listPaymentLinks({ orderId, status });
  }

  @Post('links')
  @RequirePermissions('payments:gateways:manage', 'finances:declare:own', 'orders:manage:all')
  @ApiOperation({ summary: 'Générer un lien de paiement en ligne pour une commande existante' })
  createLink(
    @Body() dto: CreatePaymentLinkDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.gateways.createPaymentLink(dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('links/:id/cancel')
  @RequirePermissions('payments:gateways:manage')
  @ApiOperation({ summary: 'Annuler un lien de paiement encore en attente' })
  cancelLink(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.gateways.cancelPaymentLink(id, actor, req.correlationId ?? 'unknown');
  }
}
