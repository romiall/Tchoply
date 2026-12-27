import { Body, Controller, Get, Param, Patch, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, Public, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  ToggleModuleDto,
  UpdateCompanyProfileDto,
  UpdateNumberingRuleDto,
  UpsertDeliveryZoneDto,
  UpsertPaymentMethodDto,
  UpsertSettingValueDto
} from './settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('bootstrap')
  @Public()
  @ApiOperation({ summary: 'Lire l’identité visuelle minimale et les modules activés de l’instance' })
  getBootstrap() {
    return this.settings.getPublicBootstrap();
  }

  @Get('profile')
  @RequirePermissions('admin:view:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Consulter le profil entreprise complet de l’instance' })
  getProfile() {
    return this.settings.getCompanyProfile();
  }

  @Patch('profile')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Mettre à jour le profil entreprise (nom, devise, fuseau, accent)' })
  updateProfile(
    @Body() dto: UpdateCompanyProfileDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.settings.updateCompanyProfile(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('modules')
  @RequirePermissions('admin:view:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Lister l’état d’activation de chaque module de l’instance' })
  listModules() {
    return this.settings.listModules();
  }

  @Patch('modules/:moduleCode')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Activer ou désactiver un module non obligatoire sans supprimer les données' })
  toggleModule(
    @Param('moduleCode') moduleCode: string,
    @Body() dto: ToggleModuleDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.settings.toggleModule(moduleCode, dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('delivery-zones')
  @RequirePermissions('admin:view:all', 'admin:manage:all', 'deliveries:view:all', 'orders:create:all')
  @ApiOperation({ summary: 'Lister les zones et frais de livraison configurés' })
  listDeliveryZones() {
    return this.settings.listDeliveryZones();
  }

  @Put('delivery-zones')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Créer ou mettre à jour une zone de livraison' })
  upsertDeliveryZone(
    @Body() dto: UpsertDeliveryZoneDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.settings.upsertDeliveryZone(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('payment-methods')
  @RequirePermissions('admin:view:all', 'admin:manage:all', 'finances:view:all', 'orders:create:all')
  @ApiOperation({ summary: 'Lister les modes de paiement configurés' })
  listPaymentMethods() {
    return this.settings.listPaymentMethods();
  }

  @Put('payment-methods')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Créer ou mettre à jour un mode de paiement' })
  upsertPaymentMethod(
    @Body() dto: UpsertPaymentMethodDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.settings.upsertPaymentMethod(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('numbering-rules')
  @RequirePermissions('admin:view:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Consulter les règles de numérotation atomiques' })
  listNumberingRules() {
    return this.settings.listNumberingRules();
  }

  @Patch('numbering-rules/:documentType')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Configurer le préfixe et le format d’une séquence documentaire' })
  updateNumberingRule(
    @Param('documentType') documentType: string,
    @Body() dto: UpdateNumberingRuleDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.settings.updateNumberingRule(
      documentType,
      dto,
      actor,
      req.correlationId ?? 'unknown'
    );
  }

  @Put('values/:key')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Enregistrer un paramètre métier non secret' })
  upsertSettingValue(
    @Param('key') key: string,
    @Body() dto: UpsertSettingValueDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.settings.upsertSettingValue(key, dto.value, actor, req.correlationId ?? 'unknown');
  }
}
