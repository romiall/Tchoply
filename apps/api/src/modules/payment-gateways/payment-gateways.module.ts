import { Module } from '@nestjs/common';
import { PaymentGatewaysWebhookController } from './payment-gateways-webhook.controller';
import { PaymentGatewaysController } from './payment-gateways.controller';
import { PaymentGatewaysService } from './payment-gateways.service';

@Module({
  controllers: [PaymentGatewaysController, PaymentGatewaysWebhookController],
  providers: [PaymentGatewaysService],
  exports: [PaymentGatewaysService]
})
export class PaymentGatewaysModule {}
