import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { InventoryService } from './inventory.service';
import { StockLedgerService } from './stock-ledger.service';
import { StockTransfersService } from './stock-transfers.service';
import { StocksController } from './stocks.controller';

@Module({
  imports: [SettingsModule],
  controllers: [StocksController],
  providers: [StockLedgerService, InventoryService, StockTransfersService],
  exports: [StockLedgerService, InventoryService, StockTransfersService]
})
export class StocksModule {}
