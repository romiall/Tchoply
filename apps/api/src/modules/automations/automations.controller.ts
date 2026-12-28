import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AutomationExecutionStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  CreateAutomationDefinitionDto,
  ScheduleFollowUpAutomationDto,
  ScheduleMultiStepSequenceDto,
  UpdateAutomationStatusDto
} from './automations.dto';
import { AutomationsService } from './automations.service';

@ApiTags('automations')
@Controller('automations')
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}

  @Get()
  @RequirePermissions('automations:manage:all', 'admin:view:all')
  @ApiOperation({ summary: 'Lister les règles d’automatisation de l’instance' })
  listDefinitions() {
    return this.automations.listDefinitions();
  }

  @Post()
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Créer une règle d’automatisation déclarative bornée' })
  createDefinition(
    @Body() dto: CreateAutomationDefinitionDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.automations.createDefinition(dto, actor, req.correlationId ?? 'auto-create');
  }

  @Patch(':id/status')
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Activer ou mettre en pause une règle d’automatisation' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAutomationStatusDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.automations.updateStatus(id, dto, actor, req.correlationId ?? 'auto-status');
  }

  @Get('executions')
  @RequirePermissions('automations:manage:all', 'admin:view:all')
  @ApiOperation({ summary: 'Journal des exécutions d’automatisations et motifs de saut/échec' })
  listExecutions(
    @Query('definitionId') definitionId?: string,
    @Query('status') status?: AutomationExecutionStatus,
    @Query('limit') limit?: string
  ) {
    return this.automations.listExecutions({
      definitionId,
      status,
      limit: limit ? Number(limit) : 50
    });
  }

  @Post('follow-ups/schedule')
  @RequirePermissions('automations:manage:all', 'conversations:reply:assigned_only')
  @ApiOperation({ summary: 'Planifier une relance commerciale individuelle encadrée' })
  scheduleFollowUp(
    @Body() dto: ScheduleFollowUpAutomationDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.automations.scheduleFollowUp(dto, actor, req.correlationId ?? 'auto-followup');
  }

  @Post('sequences/schedule')
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Planifier une séquence de relances multi-étapes avec plafond de fréquence (V1 Extended)' })
  scheduleSequence(
    @Body() dto: ScheduleMultiStepSequenceDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.automations.scheduleMultiStepSequence(dto, actor, req.correlationId ?? 'auto-seq');
  }

  @Post('executions/:id/run')
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Exécuter une relance planifiée avec revalidation complète' })
  executeScheduled(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestWithActor
  ) {
    return this.automations.executeScheduledFollowUp(id, req.correlationId ?? 'auto-run');
  }
}
