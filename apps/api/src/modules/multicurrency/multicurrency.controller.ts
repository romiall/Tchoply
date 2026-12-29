import { Body, Controller, Get, Post, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { CreateCurrencyRateDto, UpsertCurrencyDto } from './multicurrency.dto';
import { MulticurrencyService } from './multicurrency.service';

@ApiTags('currencies')
@Controller('currencies')
export class MulticurrencyController {
  constructor(private readonly multicurrency: MulticurrencyService) {}

  @Get()
  @RequirePermissions('admin:view:all', 'finances:view:all', 'orders:view:all')
  @ApiOperation({ summary: 'Lister les devises configurées sur l’instance (Phase 2 — M17_MULTICURRENCY)' })
  listCurrencies() {
    return this.multicurrency.listCurrencies();
  }

  @Put()
  @RequirePermissions('currencies:manage:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Ajouter ou mettre à jour une devise active d’instance' })
  upsertCurrency(
    @Body() dto: UpsertCurrencyDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.multicurrency.upsertCurrency(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('rates')
  @RequirePermissions('admin:view:all', 'finances:view:all', 'orders:view:all')
  @ApiOperation({ summary: 'Lister l’historique des taux de change actifs' })
  listRates() {
    return this.multicurrency.listRates();
  }

  @Post('rates')
  @RequirePermissions('currencies:manage:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Enregistrer un nouveau taux de change daté' })
  createRate(
    @Body() dto: CreateCurrencyRateDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.multicurrency.createRate(dto, actor, req.correlationId ?? 'unknown');
  }

  @Get('convert')
  @RequirePermissions('admin:view:all', 'finances:view:all', 'orders:view:all', 'procurement:view:all')
  @ApiQuery({ name: 'amountMinor', required: true })
  @ApiQuery({ name: 'from', required: true })
  @ApiQuery({ name: 'to', required: true })
  @ApiOperation({ summary: 'Convertir un montant en unités mineures côté serveur' })
  convert(
    @Query('amountMinor') amountMinor: string,
    @Query('from') from: string,
    @Query('to') to: string
  ) {
    return this.multicurrency.convertAmount({
      amountMinor: Number(amountMinor),
      from,
      to
    });
  }
}
