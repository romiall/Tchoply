import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { CreateAdCampaignSpendDto } from './predictive-analytics.dto';
import { PredictiveAnalyticsService } from './predictive-analytics.service';

@ApiTags('predictive-analytics')
@Controller('predictive')
export class PredictiveAnalyticsController {
  constructor(private readonly predictive: PredictiveAnalyticsService) {}

  @Get('ad-spends')
  @RequirePermissions('analytics:predictive:view', 'reporting:view:all')
  @ApiOperation({ summary: 'Lister les dépenses publicitaires enregistrées (Phase 2 — M13_PREDICTIVE_ANALYTICS)' })
  listAdSpends() {
    return this.predictive.listAdSpends();
  }

  @Post('ad-spends')
  @RequirePermissions('analytics:predictive:view', 'finances:validate:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Enregistrer une dépense de campagne publicitaire pour le calcul ROAS/CAC' })
  createAdSpend(
    @Body() dto: CreateAdCampaignSpendDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.predictive.createAdSpend(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('ad-roi')
  @RequirePermissions('analytics:predictive:view', 'reporting:view:all')
  @ApiQuery({ name: 'days', required: false, example: 30 })
  @ApiOperation({ summary: 'Calculer ROAS, CAC, CPL et conversion par source publicitaire sur les paiements vérifiés' })
  getAdRoi(@Query('days') days?: string) {
    return this.predictive.getAdRoiSummary(days ? Number(days) : 30);
  }

  @Get('stock-forecasts')
  @RequirePermissions('analytics:predictive:view', 'stocks:view:all')
  @ApiQuery({ name: 'windowDays', required: false, example: 30 })
  @ApiQuery({ name: 'targetCoverageDays', required: false, example: 30 })
  @ApiOperation({ summary: 'Prévoir les ruptures de stock et quantités recommandées de réapprovisionnement' })
  getStockForecasts(
    @Query('windowDays') windowDays?: string,
    @Query('targetCoverageDays') targetCoverageDays?: string
  ) {
    return this.predictive.getStockForecasts(
      windowDays ? Number(windowDays) : 30,
      targetCoverageDays ? Number(targetCoverageDays) : 30
    );
  }

  @Get('lead-scores')
  @RequirePermissions('analytics:predictive:view', 'crm:view:all')
  @ApiQuery({ name: 'limit', required: false, example: 50 })
  @ApiOperation({ summary: 'Calculer le scoring déterministe 0-100 et la priorité des prospects actifs' })
  getLeadScores(@Query('limit') limit?: string) {
    return this.predictive.getLeadScores(limit ? Number(limit) : 50);
  }
}
