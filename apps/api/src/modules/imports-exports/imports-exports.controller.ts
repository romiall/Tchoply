import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  CreateAnalyticalExportDto,
  CreatePortabilityExportDto,
  StageImportBatchDto
} from './imports-exports.dto';
import { ImportsExportsService } from './imports-exports.service';

@ApiTags('imports-exports')
@Controller()
export class ImportsExportsController {
  constructor(private readonly importsExports: ImportsExportsService) {}

  @Get('imports')
  @RequirePermissions('imports:execute:all', 'admin:view:all')
  @ApiOperation({ summary: 'Lister les lots d’import génériques CSV' })
  listImports() {
    return this.importsExports.listImportBatches();
  }

  @Get('imports/:id')
  @RequirePermissions('imports:execute:all', 'admin:view:all')
  @ApiOperation({ summary: 'Rapport détaillé d’un lot d’import (lignes valides, intégrées, ignorées, rejetées)' })
  getImportReport(@Param('id', ParseUUIDPipe) id: string) {
    return this.importsExports.getImportBatchReport(id);
  }

  @Post('imports/stage')
  @RequirePermissions('imports:execute:all')
  @ApiOperation({ summary: 'Charger un CSV en staging, valider les lignes et produire la prévisualisation' })
  stageImport(
    @Body() dto: StageImportBatchDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.importsExports.stageAndPreviewImport(dto, actor, req.correlationId ?? 'imp-stage');
  }

  @Post('imports/:id/execute')
  @RequirePermissions('imports:execute:all')
  @ApiOperation({ summary: 'Intégrer atomiquement ligne par ligne les données valides d’un lot prévisualisé' })
  executeImport(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.importsExports.executeImportBatch(id, actor, req.correlationId ?? 'imp-exec');
  }

  @Get('exports')
  @RequirePermissions('reports:export:all', 'admin:view:all')
  @ApiOperation({ summary: 'Lister les jobs d’export de portabilité' })
  listExports() {
    return this.importsExports.listExportJobs();
  }

  @Post('exports/portability')
  @RequirePermissions('reports:export:all')
  @ApiOperation({ summary: 'Générer une archive complète et ouverte de portabilité des données de l’instance' })
  createPortabilityExport(
    @Body() dto: CreatePortabilityExportDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.importsExports.createPortabilityExport(dto, actor, req.correlationId ?? 'exp-create');
  }

  @Post('exports/analytical')
  @RequirePermissions(
    'reports:export:all',
    'orders:view:all',
    'orders:view:assigned_only',
    'stocks:view:all',
    'deliveries:view:all',
    'finances:view:all'
  )
  @ApiOperation({ summary: 'Générer un export analytique XLSX, PDF ou CSV filtré strictement par RBAC (V1 Extended)' })
  createAnalyticalExport(
    @Body() dto: CreateAnalyticalExportDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.importsExports.createAnalyticalExport(dto, actor, req.correlationId ?? 'exp-ana');
  }

  @Get('exports/:id/download')
  @RequirePermissions('reports:export:all')
  @ApiOperation({ summary: 'Obtenir une URL temporaire signée après double vérification RBAC' })
  downloadExport(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.importsExports.getPortabilityExportDownload(id, actor, req.correlationId ?? 'exp-dl');
  }
}
