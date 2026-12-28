import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  UpsertChannelIntegrationDto,
  UpsertMessageTemplateDto
} from './whatsapp.dto';
import { WhatsAppService } from './whatsapp.service';

@ApiTags('whatsapp')
@Controller('whatsapp')
export class WhatsAppAdminController {
  constructor(private readonly whatsapp: WhatsAppService) {}

  @Get('integrations')
  @RequirePermissions('admin:view:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Lister les intégrations WhatsApp Cloud API configurées' })
  listIntegrations() {
    return this.whatsapp.listIntegrations();
  }

  @Put('integrations')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Configurer un compte / numéro WhatsApp dédié (référence secret hors table)' })
  upsertIntegration(
    @Body() dto: UpsertChannelIntegrationDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.whatsapp.upsertIntegration(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('templates')
  @RequirePermissions('conversations:view:all', 'conversations:view:assigned_only', 'admin:manage:all')
  @ApiOperation({ summary: 'Lister les templates WhatsApp enregistrés et leur statut d’approbation Meta' })
  @ApiQuery({ name: 'integrationId', required: false })
  listTemplates(@Query('integrationId') integrationId?: string) {
    return this.whatsapp.listTemplates(integrationId);
  }

  @Put('templates')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Enregistrer ou synchroniser un template WhatsApp' })
  upsertTemplate(
    @Body() dto: UpsertMessageTemplateDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.whatsapp.upsertTemplate(dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('integrations/:id/sync-templates')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Synchroniser les templates approuvés directement depuis Meta Cloud API' })
  syncTemplates(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.whatsapp.syncTemplatesFromMeta(id, actor, req.correlationId ?? 'unknown');
  }
}
