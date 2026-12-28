import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { QuoteStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { ConvertQuoteToOrderDto, CreateQuoteDto } from './quotes.dto';
import { QuotesService } from './quotes.service';

@ApiTags('quotes')
@Controller('quotes')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get()
  @RequirePermissions('orders:view:all', 'orders:view:assigned_only')
  @ApiOperation({ summary: 'Lister les devis formels (V1 Extended M06_QUOTES)' })
  listQuotes(
    @Query('status') status: QuoteStatus | undefined,
    @CurrentActor() actor: AuthenticatedActor
  ) {
    return this.quotes.listQuotes({ status }, actor);
  }

  @Post()
  @RequirePermissions('orders:create:all')
  @ApiOperation({ summary: 'Créer un devis formel numéroté avec date de validité' })
  createQuote(
    @Body() dto: CreateQuoteDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.quotes.createQuote(dto, actor, req.correlationId ?? 'quo-create');
  }

  @Post(':id/send')
  @RequirePermissions('orders:create:all')
  @ApiOperation({ summary: 'Marquer un devis comme envoyé au client' })
  markSent(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.quotes.transitionStatus(id, 'sent', actor, req.correlationId ?? 'quo-send');
  }

  @Post(':id/accept')
  @RequirePermissions('orders:create:all')
  @ApiOperation({ summary: 'Marquer un devis comme accepté par le client' })
  markAccepted(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.quotes.transitionStatus(id, 'accepted', actor, req.correlationId ?? 'quo-accept');
  }

  @Post(':id/convert')
  @RequirePermissions('orders:create:all')
  @ApiOperation({ summary: 'Convertir un devis en commande (revalidation obligatoire si expiré)' })
  convertToOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConvertQuoteToOrderDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.quotes.convertToOrder(id, dto, actor, req.correlationId ?? 'quo-convert');
  }
}
