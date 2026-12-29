import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { TrimString } from '../../../common/dto/trim.decorator';
import { StockMovementReason, StorageType } from '../../../infra/prisma/prisma-client';
import { InventoryConstants } from '../inventory.constants';
import { StockLineDto } from './inventory.dto';

export const BatchStates = ['live', 'empty'] as const;
export type BatchState = (typeof BatchStates)[number];

export class StockVariantQueryDto {
  @ApiPropertyOptional({ description: 'Words from the product, the pack or the SKU' })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(InventoryConstants.MaxSearchLength)
  search?: string;
}

/** A pack stock can be received for. */
export class StockVariantDto {
  @ApiProperty({ format: 'uuid' }) variantId!: string;
  @ApiProperty({ example: 'ALM-500' }) sku!: string;
  @ApiProperty({ example: '500g' }) variantNameEn!: string;
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty({ example: 'Premium Almonds' }) productNameEn!: string;
  @ApiProperty({ enum: StorageType }) storageType!: StorageType;
  @ApiProperty({ description: 'A receipt must then carry an expiry' }) isPerishable!: boolean;
  @ApiPropertyOptional({ nullable: true }) shelfLifeHours!: number | null;
}

export class ProductVariantStockDto {
  @ApiProperty({ format: 'uuid' }) variantId!: string;
  @ApiProperty({ example: 'ALM-500' }) sku!: string;
  @ApiProperty({ example: '500g' }) nameEn!: string;
  @ApiProperty() isActive!: boolean;
}

/** One product across its packs and hubs. */
export class ProductStockDto {
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty({ example: 'Premium Almonds' }) nameEn!: string;
  @ApiProperty({ enum: StorageType }) storageType!: StorageType;
  @ApiProperty() isPerishable!: boolean;
  @ApiPropertyOptional({ nullable: true }) shelfLifeHours!: number | null;
  @ApiProperty({ description: 'Published and not switched off' }) isOnSale!: boolean;
  @ApiProperty({ type: [ProductVariantStockDto] }) variants!: ProductVariantStockDto[];
  @ApiProperty({
    type: [StockLineDto],
    description: 'One per pack and hub that has ever stocked it',
  })
  lines!: StockLineDto[];
}

export class StockHistoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  variantId?: string;
}

export class StockBatchQueryDto extends StockHistoryQueryDto {
  @ApiPropertyOptional({
    enum: BatchStates,
    default: 'live',
    description: 'live: units left, first to expire first. empty: used up, latest delivery first.',
  })
  @IsOptional()
  @IsIn(BatchStates)
  state?: BatchState;
}

export class StockBatchDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) variantId!: string;
  @ApiProperty({ example: 'ALM-500' }) sku!: string;
  @ApiProperty({ example: '500g' }) variantNameEn!: string;
  @ApiProperty({ format: 'uuid' }) warehouseId!: string;
  @ApiProperty({ example: 'DHK-GUL' }) warehouseCode!: string;
  @ApiPropertyOptional({ nullable: true, description: "The supplier's lot number" })
  batchCode!: string | null;
  @ApiProperty({ description: 'Units left' }) quantity!: number;
  @ApiProperty() receivedAt!: Date;
  @ApiPropertyOptional({ nullable: true }) expiresAt!: Date | null;
  @ApiProperty({ description: 'Past its expiry, so not for sale' }) isExpired!: boolean;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Purchase cost per unit. SUPER_ADMIN only: absent for anyone else.',
  })
  unitCostPoysha?: number | null;
}

/** One change to a count. */
export class StockHistoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) variantId!: string;
  @ApiProperty({ example: 'ALM-500' }) sku!: string;
  @ApiProperty({ example: '500g' }) variantNameEn!: string;
  @ApiProperty({ example: 'DHK-GUL' }) warehouseCode!: string;
  @ApiPropertyOptional({ nullable: true }) batchCode!: string | null;
  @ApiProperty({ description: 'Signed. Positive added, negative removed.' }) delta!: number;
  @ApiProperty({ enum: StockMovementReason }) reason!: StockMovementReason;
  @ApiPropertyOptional({ nullable: true }) note!: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Null for a sale, and for staff with no name on their account',
  })
  actorName!: string | null;
  @ApiProperty() createdAt!: Date;
}
