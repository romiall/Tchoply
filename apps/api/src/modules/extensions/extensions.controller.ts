import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { InstallExtensionDto, UpdateExtensionDto } from './extensions.dto';
import { ExtensionsService } from './extensions.service';

@ApiTags('extensions')
@Controller('extensions')
export class ExtensionsController {
  constructor(private readonly extensions: ExtensionsService) {}

  @Get('catalog')
  @RequirePermissions('extensions:manage:all')
  @ApiOperation({ summary: 'Consulter le catalogue de connecteurs & extensions (Phase 2 — M19_EXTENSIONS)' })
  getCatalog() {
    return this.extensions.getCatalog();
  }

  @Get()
  @RequirePermissions('extensions:manage:all')
  @ApiOperation({ summary: 'Lister les extensions installées et leurs dernières livraisons webhook' })
  listInstalled() {
    return this.extensions.listInstalled();
  }

  @Post()
  @RequirePermissions('extensions:manage:all')
  @ApiOperation({ summary: 'Installer et configurer une extension ou un webhook sortant signé HMAC' })
  install(
    @Body() dto: InstallExtensionDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.extensions.installExtension(dto, actor, req.correlationId ?? 'unknown');
  }

  @Patch(':id')
  @RequirePermissions('extensions:manage:all')
  @ApiOperation({ summary: 'Activer, désactiver ou reconfigurer une extension installée' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExtensionDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.extensions.updateExtension(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/test-webhook')
  @RequirePermissions('extensions:manage:all')
  @ApiOperation({ summary: 'Envoyer un événement extension.ping signé HMAC pour tester le récepteur tiers' })
  testWebhook(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.extensions.sendTestWebhook(id, actor, req.correlationId ?? 'unknown');
  }
}
