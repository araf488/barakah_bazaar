import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsISO8601,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';
import { TrimString } from '../../../common/dto/trim.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { StockMovementReason } from '../../../infra/prisma/prisma-client';
import { InventoryConstants } from '../inventory.constants';

export const StockLevelFilters = ['out', 'low'] as const;
export type StockLevelFilter = (typeof StockLevelFilters)[number];

/** Why staff may correct a count. The other reasons belong to receipts, orders and transfers. */
export const AdjustmentReasons = [
  StockMovementReason.ADJUSTMENT,
  StockMovementReason.DAMAGE,
  StockMovementReason.EXPIRY,
  StockMovementReason.RETURN,
] as const;
export type AdjustmentReason = (typeof AdjustmentReasons)[number];

/** One stock line, as the warehouse sees it. */
export class StockLineDto {
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty({ format: 'uuid' }) variantId!: string;
  @ApiProperty({ example: 'ALM-500' }) sku!: string;
  @ApiProperty({ example: 'Premium Almonds' }) productNameEn!: string;
  @ApiProperty({ example: '500g' }) variantNameEn!: string;
  @ApiProperty({ format: 'uuid' }) warehouseId!: string;
  @ApiProperty({ example: 'DHK-GUL' }) warehouseCode!: string;
  @ApiProperty({ example: 'Gulshan hub' }) warehouseNameEn!: string;
  @ApiProperty({ description: 'False for a draft, or a pack or product switched off' })
  isOnSale!: boolean;
  @ApiProperty() quantityOnHand!: number;
  @ApiProperty({ description: 'Held for open orders' }) quantityReserved!: number;
  @ApiProperty({ description: 'On the shelf but past expiry, so not for sale' })
  quantityExpired!: number;
  @ApiProperty({ description: 'onHand minus expired minus reserved: what can still be sold' })
  quantityAvailable!: number;
  @ApiPropertyOptional({
    nullable: true,
    description: `Null: the default, ${InventoryConstants.DefaultLowStockLevel}. 0: no alert.`,
  })
  reorderLevel!: number | null;
  @ApiProperty({ description: 'Some left, but no more than the level. False when none are left.' })
  isLow!: boolean;
  @ApiPropertyOptional({ nullable: true, description: 'Earliest expiry still in stock' })
  nextExpiryAt!: Date | null;
}

export class StockQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Words from the product, the pack or the SKU' })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(InventoryConstants.MaxSearchLength)
  search?: string;

  @ApiPropertyOptional({
    enum: StockLevelFilters,
    description: 'Only what is on sale and has run out, or is running low, in an open hub',
  })
  @IsOptional()
  @IsIn(StockLevelFilters)
  level?: StockLevelFilter;

  @ApiPropertyOptional({
    description: 'Only lines with a batch expiring within N days, expired ones included',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  expiringWithinDays?: number;
}

/** Booking a delivery of stock into a warehouse. */
export class ReceiveStockDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  warehouseId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  variantId!: string;

  @ApiProperty({ example: 120, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(InventoryConstants.MaxMovementQuantity)
  quantity!: number;

  @ApiPropertyOptional({ description: "The supplier's lot number, when they give one" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(InventoryConstants.MaxBatchCodeLength)
  batchCode?: string | null;

  @ApiPropertyOptional({ description: 'Required for perishables. ISO 8601.' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null;

  @ApiPropertyOptional({ description: 'Purchase cost per unit in poysha, for margin reporting' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(InventoryConstants.MaxUnitCostPoysha)
  unitCostPoysha?: number | null;

  @ApiPropertyOptional({ maxLength: InventoryConstants.MaxNoteLength })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(InventoryConstants.MaxNoteLength)
  note?: string | null;
}

/**
 * A correction. Positive adds, negative removes.
 *
 * `reason` is mandatory and constrained: an unexplained adjustment is indistinguishable from
 * theft, and the whole point of the ledger is that a discrepancy can be accounted for.
 */
export class AdjustStockDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  warehouseId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  variantId!: string;

  @ApiProperty({ example: -3, description: 'Signed. Positive adds, negative removes.' })
  @Type(() => Number)
  @IsInt()
  @Min(-InventoryConstants.MaxMovementQuantity)
  @Max(InventoryConstants.MaxMovementQuantity)
  @NotEquals(0)
  delta!: number;

  @ApiProperty({ enum: AdjustmentReasons })
  @IsIn(AdjustmentReasons)
  reason!: AdjustmentReason;

  @ApiProperty({ maxLength: InventoryConstants.MaxNoteLength, description: 'Why. Required.' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(InventoryConstants.MaxNoteLength)
  note!: string;
}

export class StockMovementDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() delta!: number;
  @ApiProperty({ enum: StockMovementReason }) reason!: StockMovementReason;
  @ApiPropertyOptional({ nullable: true }) note!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorId!: string | null;
  @ApiPropertyOptional({ nullable: true }) referenceType!: string | null;
  @ApiPropertyOptional({ nullable: true }) referenceId!: string | null;
  @ApiProperty() createdAt!: Date;
}
