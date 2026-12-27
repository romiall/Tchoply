import { Module } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { StockLedgerService } from './stock-ledger.service';
import { StocksController } from './stocks.controller';

@Module({
  controllers: [StocksController],
  providers: [StockLedgerService, InventoryService],
  exports: [StockLedgerService, InventoryService]
})
export class StocksModule {}
