import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { JournalEntryStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import {
  CreateJournalEntryDto,
  CreateLedgerAccountDto,
  ReverseJournalEntryDto
} from './accounting.dto';
import { AccountingService } from './accounting.service';

@ApiTags('accounting')
@Controller('accounting')
export class AccountingController {
  constructor(private readonly accounting: AccountingService) {}

  @Get('accounts')
  @RequirePermissions('accounting:view:all', 'accounting:manage:all')
  @ApiOperation({ summary: 'Lister le plan comptable configurable de l’instance (Phase 2 — M18_ACCOUNTING)' })
  listAccounts() {
    return this.accounting.listAccounts();
  }

  @Post('accounts/bootstrap')
  @RequirePermissions('accounting:manage:all')
  @ApiOperation({ summary: 'Initialiser idempotemment le plan comptable standard neutre' })
  bootstrapAccounts(@CurrentActor() actor: AuthenticatedActor, @Req() req: RequestWithActor) {
    return this.accounting.bootstrapDefaultAccounts(actor, req.correlationId ?? 'unknown');
  }

  @Post('accounts')
  @RequirePermissions('accounting:manage:all')
  @ApiOperation({ summary: 'Ajouter un compte au plan comptable' })
  createAccount(
    @Body() dto: CreateLedgerAccountDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.accounting.createAccount(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('entries')
  @RequirePermissions('accounting:view:all', 'accounting:manage:all')
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'journalCode', required: false })
  @ApiOperation({ summary: 'Lister les écritures comptables en partie double' })
  listEntries(
    @Query('status') status?: JournalEntryStatus,
    @Query('journalCode') journalCode?: string
  ) {
    return this.accounting.listEntries({ status, journalCode });
  }

  @Post('entries')
  @RequirePermissions('accounting:manage:all')
  @ApiOperation({ summary: 'Créer une écriture comptable en brouillon (vérification stricte Débit = Crédit)' })
  createEntry(
    @Body() dto: CreateJournalEntryDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.accounting.createEntry(dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('entries/:id/post')
  @RequirePermissions('accounting:manage:all')
  @ApiOperation({ summary: 'Valider définitivement une écriture (devient immuable)' })
  postEntry(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.accounting.postEntry(id, actor, req.correlationId ?? 'unknown');
  }

  @Post('entries/:id/reverse')
  @RequirePermissions('accounting:manage:all')
  @ApiOperation({ summary: 'Contre-passer une écriture validée en générant son écriture miroir' })
  reverseEntry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseJournalEntryDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.accounting.reverseEntry(id, dto, actor, req.correlationId ?? 'unknown');
  }

  @Post('entries/sync-operations')
  @RequirePermissions('accounting:manage:all')
  @ApiOperation({ summary: 'Générer automatiquement et idempotemment les écritures depuis paiements, dépenses et achats' })
  syncOperations(@CurrentActor() actor: AuthenticatedActor, @Req() req: RequestWithActor) {
    return this.accounting.syncOperationalEntries(actor, req.correlationId ?? 'unknown');
  }

  @Get('trial-balance')
  @RequirePermissions('accounting:view:all', 'accounting:manage:all')
  @ApiOperation({ summary: 'Calculer la balance générale équilibrée des comptes' })
  getTrialBalance() {
    return this.accounting.getTrialBalance();
  }

  @Get('export/fec')
  @RequirePermissions('accounting:view:all', 'accounting:manage:all')
  @Header('Content-Type', 'text/tab-separated-values; charset=utf-8')
  @ApiOperation({ summary: 'Exporter le fichier des écritures comptables au format ERP/FEC (TSV UTF-8)' })
  async exportFec() {
    const { content } = await this.accounting.exportFecTsv();
    return content;
  }
}
