import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { StocksModule } from '../stocks/stocks.module';
import { ProcurementController } from './procurement.controller';
import { ProcurementService } from './procurement.service';

@Module({
  imports: [SettingsModule, StocksModule],
  controllers: [ProcurementController],
  providers: [ProcurementService],
  exports: [ProcurementService]
})
export class ProcurementModule {}
