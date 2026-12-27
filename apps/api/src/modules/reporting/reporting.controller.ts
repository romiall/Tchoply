import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor } from '../auth/auth.types';
import { ReportingService } from './reporting.service';

@ApiTags('reporting')
@Controller('api/v1/reports')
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
}
