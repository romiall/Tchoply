import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  RawBodyRequest,
  Req
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RequestWithCorrelation } from '../../common/observability/correlation-id.middleware';
import { Public, SkipCsrf } from '../auth/auth.decorators';
import { PaymentWebhookPayloadDto } from './payment-gateways.dto';
import { PaymentGatewaysService } from './payment-gateways.service';

@ApiTags('webhooks')
@Public()
@SkipCsrf()
@Controller('webhooks/payments')
export class PaymentGatewaysWebhookController {
  constructor(private readonly gateways: PaymentGatewaysService) {}

  @Post(':gatewayCode')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réception authentifiée HMAC-SHA256 et idempotente des webhooks de paiement automatisés'
  })
  receiveWebhook(
    @Param('gatewayCode') gatewayCode: string,
    @Req() req: RawBodyRequest<RequestWithCorrelation>,
    @Headers('x-payment-signature') signatureHeader: string | undefined,
    @Body() payload: PaymentWebhookPayloadDto
  ) {
    return this.gateways.processSignedWebhook({
      gatewayCode,
      rawBody: req.rawBody,
      signatureHeader,
      payload,
      correlationId: req.correlationId ?? 'unknown'
    });
  }
}
