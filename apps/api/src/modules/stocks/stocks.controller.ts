import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { InventoryService } from './inventory.service';
import { StockLedgerService } from './stock-ledger.service';
import {
  CreateInventoryCountDto,
  CreateStockLocationDto,
  RecordStockAdjustmentDto,
  RecordStockMovementDto,
  RejectInventoryCountDto
} from './stocks.dto';

@ApiTags('stocks')
@Controller('stocks')
export class StocksController {
  constructor(
    private readonly ledger: StockLedgerService,
    private readonly inventory: InventoryService
  ) {}

  @Get('locations')
  @RequirePermissions('stocks:view:all')
  @ApiOperation({ summary: 'Lister les emplacements de stock de l’instance' })
  listLocations() {
    return this.ledger.listLocations();
  }

  @Post('locations')
  @RequirePermissions('stocks:manage:all')
  @ApiOperation({ summary: 'Créer un emplacement de stock simple' })
  createLocation(
    @Body() dto: CreateStockLocationDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.ledger.createLocation(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('balances')
  @RequirePermissions('stocks:view:all')
  @ApiOperation({ summary: 'Consulter les quantités physique, réservée et disponible' })
  @ApiQuery({ name: 'locationId', required: false })
  @ApiQuery({ name: 'variantId', required: false })
  listBalances(
    @Query('locationId') locationId?: string,
    @Query('variantId') variantId?: string
  ) {
    return this.ledger.listBalances({ locationId, variantId });
  }

  @Get('movements')
  @RequirePermissions('stocks:view:all')
  @ApiOperation({ summary: 'Consulter le journal append-only des mouvements de stock' })
  @ApiQuery({ name: 'locationId', required: false })
  @ApiQuery({ name: 'variantId', required: false })
  @ApiQuery({ name: 'limit', required: false })
  listMovements(
    @Query('locationId') locationId?: string,
    @Query('variantId') variantId?: string,
    @Query('limit') limit?: string
  ) {
    return this.ledger.listMovements({
      locationId,
      variantId,
      limit: limit ? Number(limit) : undefined
    });
  }

  @Get('alerts')
  @RequirePermissions('stocks:view:all')
  @ApiOperation({ summary: 'Lister les variantes ayant atteint leur seuil minimal de stock' })
  listAlerts() {
    return this.ledger.getLowStockAlerts();
  }

  @Get('reconcile')
  @RequirePermissions('stocks:manage:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Vérifier la concordance exacte entre stock_movement et stock_balance' })
  reconcile() {
    return this.ledger.reconcileBalances();
  }

  @Post('entries')
  @RequirePermissions('stocks:entry:all')
  @ApiOperation({ summary: 'Enregistrer une entrée de stock tracée' })
  recordEntry(
    @Body() dto: RecordStockMovementDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.ledger.recordManualEntry(dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('exits')
  @RequirePermissions('stocks:entry:all')
  @ApiOperation({ summary: 'Enregistrer une sortie de stock motivée' })
  recordExit(
    @Body() dto: RecordStockMovementDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.ledger.recordManualExitOrLoss(
      { ...dto, movementType: 'exit' },
      actor,
      req.correlationId ?? 'unknown'
    );
  }

  @Post('losses')
  @RequirePermissions('stocks:entry:all')
  @ApiOperation({ summary: 'Déclarer une perte de stock avec motif obligatoire' })
  recordLoss(
    @Body() dto: RecordStockMovementDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.ledger.recordManualExitOrLoss(
      { ...dto, movementType: 'loss' },
      actor,
      req.correlationId ?? 'unknown'
    );
  }

  @Post('adjustments')
  @RequirePermissions('stocks:approve:all')
  @ApiOperation({ summary: 'Enregistrer un ajustement de stock approuvé avec motif' })
  recordAdjustment(
    @Body() dto: RecordStockAdjustmentDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.ledger.recordManualAdjustment(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('inventories')
  @RequirePermissions('stocks:view:all')
  @ApiOperation({ summary: 'Lister les inventaires' })
  @ApiQuery({ name: 'locationId', required: false })
  listInventories(@Query('locationId') locationId?: string) {
    return this.inventory.listInventories(locationId);
  }

  @Post('inventories')
  @RequirePermissions('stocks:adjust:all')
  @ApiOperation({ summary: 'Créer un brouillon d’inventaire sans modifier stock_balance' })
  createInventory(
    @Body() dto: CreateInventoryCountDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.inventory.createDraft(dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('inventories/:id/submit')
  @RequirePermissions('stocks:adjust:all')
  @ApiOperation({ summary: 'Soumettre un inventaire pour approbation' })
  submitInventory(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.inventory.submit(id, actor, req.correlationId ?? 'unknown');
  }

  @Post('inventories/:id/approve')
  @RequirePermissions('stocks:approve:all')
  @ApiOperation({ summary: 'Approuver un inventaire et générer atomiquement les ajustements' })
  approveInventory(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.inventory.approve(id, actor, req.correlationId ?? 'unknown');
  }

  @Post('inventories/:id/reject')
  @RequirePermissions('stocks:approve:all')
  @ApiOperation({ summary: 'Rejeter un inventaire soumis avec motif obligatoire' })
  rejectInventory(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectInventoryCountDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.inventory.reject(id, dto.reason, actor, req.correlationId ?? 'unknown');
  }
}
