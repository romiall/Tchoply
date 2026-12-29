import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { LicenseStatus, ManagedInstanceHealth } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  CreateManagedInstanceDto,
  CreateRolloutJobDto,
  UpdateManagedInstanceDto,
  UpdateRolloutJobDto
} from './control-plane.dto';
import { ControlPlaneService } from './control-plane.service';

@ApiTags('control-plane')
@Controller('control-plane')
export class ControlPlaneController {
  constructor(private readonly controlPlane: ControlPlaneService) {}

  @Get('overview')
  @RequirePermissions('control_plane:manage:all')
  @ApiQuery({ name: 'licenseStatus', required: false })
  @ApiQuery({ name: 'healthStatus', required: false })
  @ApiOperation({ summary: 'Vue flotte des instances dédiées Tchoply (Phase 2 — M20_CONTROL_PLANE)' })
  getOverview(
    @Query('licenseStatus') licenseStatus?: LicenseStatus,
    @Query('healthStatus') healthStatus?: ManagedInstanceHealth
  ) {
    return this.controlPlane.getFleetOverview({ licenseStatus, healthStatus });
  }

  @Post('instances')
  @RequirePermissions('control_plane:manage:all')
  @ApiOperation({ summary: 'Enregistrer une instance cliente dédiée dans le registre flotte' })
  createInstance(
    @Body() dto: CreateManagedInstanceDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.controlPlane.createInstance(dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch('instances/:id')
  @RequirePermissions('control_plane:manage:all')
  @ApiOperation({ summary: 'Mettre à jour licence, profil ou modules d’une instance gérée' })
  updateInstance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateManagedInstanceDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.controlPlane.updateInstance(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('instances/:id/probe')
  @RequirePermissions('control_plane:manage:all')
  @ApiOperation({ summary: 'Sonder activement /health/ready d’une instance dédiée (anti-SSRF)' })
  probeInstance(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.controlPlane.probeInstanceHealth(id, actor, req.correlationId ?? 'unknown');
  }

  @Post('instances/:id/rollouts')
  @RequirePermissions('control_plane:manage:all')
  @ApiOperation({ summary: 'Planifier ou lancer un déploiement de nouvelle release SemVer' })
  createRollout(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRolloutJobDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.controlPlane.createRolloutJob(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch('rollouts/:jobId')
  @RequirePermissions('control_plane:manage:all')
  @ApiOperation({ summary: 'Faire progresser ou clôturer une tâche de déploiement (succeeded/rolled_back/failed)' })
  updateRollout(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Body() dto: UpdateRolloutJobDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.controlPlane.updateRolloutJob(jobId, dto, actor, req.correlationId ?? 'unknown');
  }
}
