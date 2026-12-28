import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { AiGatewayService } from './ai-gateway.service';
import {
  CreateAiPromptProfileDto,
  RequestInternalAiSuggestionDto,
  TriggerAiConversationProcessingDto,
  UpsertAiConfigurationDto
} from './ai.dto';

@ApiTags('ai')
@Controller('ai')
export class AiAdminController {
  constructor(private readonly aiGateway: AiGatewayService) {}

  @Get('configurations')
  @RequirePermissions('ai:manage:all', 'ai:view_costs:all')
  @ApiOperation({ summary: 'Lister les configurations IA par capacité (texte, vocal, média, outils)' })
  listConfigurations() {
    return this.aiGateway.listConfigurations();
  }

  @Put('configurations')
  @RequirePermissions('ai:manage:all')
  @ApiOperation({ summary: 'Configurer une capacité IA, son fournisseur, son modèle et son plafond mensuel' })
  upsertConfiguration(
    @Body() dto: UpsertAiConfigurationDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.aiGateway.upsertConfiguration(dto, actor, req.correlationId ?? 'ai-config');
  }

  @Get('prompts')
  @RequirePermissions('ai:manage:all')
  @ApiOperation({ summary: 'Lister les profils versionnés de consignes métier IA' })
  listPromptProfiles() {
    return this.aiGateway.listPromptProfiles();
  }

  @Post('prompts')
  @RequirePermissions('ai:manage:all')
  @ApiOperation({ summary: 'Créer une nouvelle version de consignes métier IA' })
  createPromptProfile(
    @Body() dto: CreateAiPromptProfileDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.aiGateway.createPromptProfile(dto, actor, req.correlationId ?? 'ai-prompt');
  }

  @Get('usage')
  @RequirePermissions('ai:view_costs:all', 'ai:manage:all')
  @ApiOperation({ summary: 'Consulter consommations, coûts estimés et utilisation des plafonds mensuels IA' })
  getUsageSummary() {
    return this.aiGateway.getUsageSummary();
  }

  @Get('interactions')
  @RequirePermissions('ai:view_costs:all', 'ai:manage:all')
  @ApiOperation({ summary: 'Journal des interactions IA et appels d’outils serveur' })
  listInteractions(@Query('limit') limit?: string) {
    return this.aiGateway.listInteractions(limit ? Number(limit) : 50);
  }

  @Post('conversations/:id/process')
  @RequirePermissions('conversations:reply:assigned_only', 'ai:manage:all')
  @ApiOperation({ summary: 'Déclencher le traitement IA contrôlé sur une conversation active' })
  processConversation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TriggerAiConversationProcessingDto,
    @Req() req: RequestWithActor
  ) {
    return this.aiGateway.processInboundMessage({
      conversationId: id,
      sourceMessageId: dto.sourceMessageId,
      correlationId: req.correlationId ?? 'ai-process'
    });
  }

  @Post('conversations/:id/suggest')
  @RequirePermissions('conversations:reply:assigned_only', 'ai:manage:all')
  @ApiOperation({
    summary: 'Générer une suggestion interne IA (résumé ou brouillon — jamais envoyée au client)'
  })
  suggestInternal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RequestInternalAiSuggestionDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.aiGateway.generateInternalSuggestion({
      conversationId: id,
      kind: dto.kind,
      actor,
      correlationId: req.correlationId ?? 'ai-suggest'
    });
  }
}
