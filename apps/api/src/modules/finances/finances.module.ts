import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { FinancesController } from './finances.controller';
import { FinancesService } from './finances.service';

@Module({
  imports: [SettingsModule],
  controllers: [FinancesController],
  providers: [FinancesService],
  exports: [FinancesService]
})
export class FinancesModule {}
