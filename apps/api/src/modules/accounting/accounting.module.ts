import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { AccountingController } from './accounting.controller';
import { AccountingService } from './accounting.service';

@Module({
  imports: [SettingsModule],
  controllers: [AccountingController],
  providers: [AccountingService],
  exports: [AccountingService]
})
export class AccountingModule {}
