import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { StocksModule } from '../stocks/stocks.module';
import { ImportsExportsController } from './imports-exports.controller';
import { ImportsExportsService } from './imports-exports.service';

@Module({
  imports: [StocksModule, MediaModule],
  controllers: [ImportsExportsController],
  providers: [ImportsExportsService],
  exports: [ImportsExportsService]
})
export class ImportsExportsModule {}
