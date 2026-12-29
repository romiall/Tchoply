import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { MetricsController, OpsAdminController } from './ops-observability.controller';
import { OpsObservabilityService } from './ops-observability.service';

@Module({
  imports: [MediaModule, WhatsAppModule],
  controllers: [HealthController, MetricsController, OpsAdminController],
  providers: [HealthService, OpsObservabilityService],
  exports: [OpsObservabilityService]
})
export class HealthModule {}
