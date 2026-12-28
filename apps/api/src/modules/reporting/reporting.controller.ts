import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor } from '../auth/auth.types';
import { ReportingService } from './reporting.service';

@ApiTags('reporting')
@Controller('reports')
export class ReportingController {
  constructor(private readonly reporting: ReportingService) {}

  @Get('dashboard')
  @RequirePermissions(
    'reports:view:all',
    'orders:view:all',
    'orders:view:assigned_only',
    'stocks:view:all',
    'deliveries:view:all',
    'finances:view:all'
  )
  @ApiOperation({
    summary: 'Tableau de bord opérationnel filtré par rôle et période (CA confirmé vs déclaré vs vérifié)'
  })
  getDashboard(
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.reporting.getDashboardSummary({ from, to }, actor);
  }

  @Get('margins')
  @RequirePermissions('catalog:view_cost:all')
  @ApiOperation({
    summary: 'Marges brutes et résultat net opérationnel (V1 Extended M12_EXPENSES — coût manquant = marge inconnue)'
  })
  getMargins(
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.reporting.getMarginsReport({ from, to }, actor);
  }
}
