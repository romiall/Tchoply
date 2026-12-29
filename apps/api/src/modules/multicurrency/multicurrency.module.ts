import { Module } from '@nestjs/common';
import { MulticurrencyController } from './multicurrency.controller';
import { MulticurrencyService } from './multicurrency.service';

@Module({
  controllers: [MulticurrencyController],
  providers: [MulticurrencyService],
  exports: [MulticurrencyService]
})
export class MulticurrencyModule {}
