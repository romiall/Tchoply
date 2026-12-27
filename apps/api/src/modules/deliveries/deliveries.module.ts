import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { StocksModule } from '../stocks/stocks.module';
import { DeliveriesController } from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';

@Module({
  imports: [StocksModule, SettingsModule],
  controllers: [DeliveriesController],
  providers: [DeliveriesService],
  exports: [DeliveriesService]
})
export class DeliveriesModule {}
