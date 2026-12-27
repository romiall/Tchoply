import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DeliveryMissionStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  AssignMissionDto,
  CreateMissionDto,
  ResolveSyncConflictDto,
  SyncDeliveryBatchDto,
  TransitionMissionDto
} from './deliveries.dto';
import { DeliveriesService } from './deliveries.service';

@ApiTags('deliveries')
@Controller('api/v1/deliveries')
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Get('missions')
  @RequirePermissions('deliveries:view:all', 'deliveries:manage:all', 'deliveries:execute:own')
  @ApiOperation({ summary: 'Lister les missions de livraison (cloisonné aux missions du livreur si terrain)' })
  listMissions(
    @Query('status') status: DeliveryMissionStatus | undefined,
    @Query('courierUserId') courierUserId: string | undefined,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.deliveries.listMissions({ status, courierUserId }, actor);
  }

  @Get('missions/:id')
  @RequirePermissions('deliveries:view:all', 'deliveries:manage:all', 'deliveries:execute:own')
  @ApiOperation({ summary: 'Consulter le détail complet d’une mission, ses preuves et incidents' })
  getMission(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.deliveries.getMission(id, actor);
  }

  @Post('missions')
  @RequirePermissions('deliveries:manage:all')
  @ApiOperation({ summary: 'Créer une mission de livraison depuis une commande éligible' })
  createMission(
    @Body() dto: CreateMissionDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.deliveries.createMission(dto, actor, req.correlationId ?? 'del-create');
  }

  @Post('missions/:id/assign')
  @RequirePermissions('deliveries:manage:all')
  @ApiOperation({ summary: 'Affecter ou réaffecter un livreur avec motif et incrément de version' })
  assignMission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignMissionDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.deliveries.assignMission(id, dto, actor, req.correlationId ?? 'del-assign');
  }

  @Post('missions/:id/transition')
  @RequirePermissions('deliveries:manage:all', 'deliveries:execute:own')
  @ApiOperation({ summary: 'Faire évoluer le statut d’une mission (preuves, déstockage et encaissement atomiques)' })
  transitionMission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionMissionDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.deliveries.transitionMission(id, dto, actor, req.correlationId ?? 'del-trans');
  }

  @Post('sync')
  @RequirePermissions('deliveries:execute:own', 'deliveries:manage:all')
  @ApiOperation({ summary: 'Synchroniser un lot d’opérations hors-ligne PWA de façon idempotente' })
  syncOfflineBatch(
    @Body() dto: SyncDeliveryBatchDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.deliveries.syncOfflineBatch(dto, actor, req.correlationId ?? 'del-sync');
  }

  @Get('conflicts')
  @RequirePermissions('deliveries:view:all', 'deliveries:manage:all')
  @ApiOperation({ summary: 'Lister les conflits de synchronisation terrain à arbitrer' })
  listConflicts(@Query('status') status?: 'open' | 'resolved') {
    return this.deliveries.listConflicts(status);
  }

  @Post('conflicts/:id/resolve')
  @RequirePermissions('deliveries:manage:all')
  @ApiOperation({ summary: 'Résoudre un conflit de synchronisation PWA avec motif tracé' })
  resolveConflict(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveSyncConflictDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.deliveries.resolveConflict(id, dto, actor, req.correlationId ?? 'del-conflict');
  }
}
