import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AuthModule } from '../auth/auth.module';
import { GeoModule } from '../geo/geo.module';
import { InventoryController } from './inventory.controller';
import { InventoryRepository } from './inventory.repository';
import { InventoryService } from './inventory.service';
import { StockCorrectionController } from './stock-correction.controller';
import { StockCorrectionRepository } from './stock-correction.repository';
import { StockCorrectionService } from './stock-correction.service';
import { StockReadController } from './stock-read.controller';
import { StockReadRepository } from './stock-read.repository';
import { StockReadService } from './stock-read.service';
import { WarehouseService } from './warehouse.service';

/**
 * Warehouse stock, batches and the stock ledger.
 *
 * Imports AdminModule for the catalog repository — a receipt has to confirm the variant is
 * real and sellable, and duplicating that lookup would mean two answers to the same question.
 */
@Module({
  imports: [AuthModule, AdminModule, GeoModule],
  controllers: [InventoryController, StockReadController, StockCorrectionController],
  providers: [
    InventoryService,
    WarehouseService,
    InventoryRepository,
    StockReadService,
    StockReadRepository,
    StockCorrectionService,
    StockCorrectionRepository,
  ],
  exports: [InventoryService, WarehouseService, InventoryRepository],
})
export class InventoryModule {}
