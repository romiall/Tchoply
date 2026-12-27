import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  RawBodyRequest,
  Req
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RequestWithCorrelation } from '../../common/observability/correlation-id.middleware';
import { Public, SkipCsrf } from '../auth/auth.decorators';
import { MetaWebhookPayload, WhatsAppService } from './whatsapp.service';

@ApiTags('webhooks')
@Public()
@SkipCsrf()
@Controller('webhooks/meta/whatsapp')
export class WhatsAppWebhookController {
  constructor(private readonly whatsapp: WhatsAppService) {}

  @Get()
  @ApiOperation({ summary: 'Challenge de vérification initial Meta WhatsApp Cloud API' })
  verifyChallenge(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') verifyToken?: string,
    @Query('hub.challenge') challenge?: string
  ): string {
    return this.whatsapp.verifyWebhookChallenge(mode, verifyToken, challenge);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Réception authentifiée HMAC et idempotente des événements Meta WhatsApp' })
  receiveWebhook(
    @Req() req: RawBodyRequest<RequestWithCorrelation>,
    @Headers('x-hub-signature-256') signatureHeader: string | undefined,
    @Body() payload: MetaWebhookPayload
  ) {
    return this.whatsapp.ingestMetaWebhook({
      rawBody: req.rawBody,
      signatureHeader,
      payload,
      correlationId: req.correlationId ?? 'unknown'
    });
  }
}
