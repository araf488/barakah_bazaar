import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { TrimString } from '../../../common/dto/trim.decorator';
import { StockMovementReason } from '../../../infra/prisma/prisma-client';
import { InventoryConstants } from '../inventory.constants';

/** Why a batch is thrown away. */
export const WriteOffReasons = [StockMovementReason.EXPIRY, StockMovementReason.DAMAGE] as const;
export type WriteOffReason = (typeof WriteOffReasons)[number];

export class WriteOffBatchDto {
  @ApiProperty({ enum: WriteOffReasons })
  @IsIn(WriteOffReasons)
  reason!: WriteOffReason;

  @ApiPropertyOptional({ minimum: 1, description: 'Everything left in the batch when absent' })
  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @ApiPropertyOptional({ maxLength: InventoryConstants.MaxNoteLength })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(InventoryConstants.MaxNoteLength)
  note?: string | null;
}

export class SetReorderLevelDto {
  @ApiProperty({
    nullable: true,
    type: Number,
    description: `Units left that count as low. Null: the default, ${InventoryConstants.DefaultLowStockLevel}. 0: no alert.`,
  })
  @ValidateIf((dto: SetReorderLevelDto) => dto.reorderLevel !== null)
  @IsInt()
  @Min(0)
  @Max(InventoryConstants.MaxMovementQuantity)
  reorderLevel!: number | null;
}

export class SetBatchCostDto {
  @ApiProperty({ nullable: true, type: Number, description: 'Per unit. Null: not known.' })
  @ValidateIf((dto: SetBatchCostDto) => dto.unitCostPoysha !== null)
  @IsInt()
  @Min(0)
  @Max(InventoryConstants.MaxUnitCostPoysha)
  unitCostPoysha!: number | null;
}

export class BatchCostDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiPropertyOptional({ nullable: true }) unitCostPoysha!: number | null;
}
