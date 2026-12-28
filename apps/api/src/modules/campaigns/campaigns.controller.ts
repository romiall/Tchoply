import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  ApproveCampaignDto,
  CreateCampaignDto,
  UpdateCampaignDto
} from './campaigns.dto';
import { CampaignsService } from './campaigns.service';

@ApiTags('campaigns')
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @RequirePermissions('automations:manage:all', 'admin:view:all')
  @ApiOperation({ summary: 'Lister les campagnes ciblées (V1 Extended M10_CAMPAIGNS)' })
  listCampaigns() {
    return this.campaigns.listCampaigns();
  }

  @Get(':id')
  @RequirePermissions('automations:manage:all', 'admin:view:all')
  @ApiOperation({ summary: 'Détail d’une campagne et statuts par destinataire' })
  getCampaign(@Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.getCampaign(id);
  }

  @Post()
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Créer un brouillon de campagne ciblée' })
  createCampaign(
    @Body() dto: CreateCampaignDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.campaigns.createCampaign(dto, actor, req.correlationId ?? 'camp-create');
  }

  @Patch(':id')
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Modifier une campagne (invalide toute approbation existante)' })
  updateCampaign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCampaignDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.campaigns.updateCampaign(id, dto, actor, req.correlationId ?? 'camp-update');
  }

  @Post(':id/prepare-audience')
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Prévisualiser et préparer l’audience (exclut les opt-out connus)' })
  prepareAudience(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.campaigns.prepareAudience(id, actor, req.correlationId ?? 'camp-audience');
  }

  @Post(':id/approve')
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Approuver humainement une campagne avant envoi' })
  approveCampaign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveCampaignDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.campaigns.approveCampaign(id, dto, actor, req.correlationId ?? 'camp-approve');
  }

  @Post(':id/launch')
  @RequirePermissions('automations:manage:all')
  @ApiOperation({ summary: 'Lancer l’envoi d’une campagne approuvée avec recontrôle opt-out individuel' })
  launchCampaign(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.campaigns.launchCampaign(id, actor, req.correlationId ?? 'camp-launch');
  }
}
