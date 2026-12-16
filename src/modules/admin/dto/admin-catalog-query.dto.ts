import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { TrimString } from '../../../common/dto/trim.decorator';
import { PricingMode, StorageType } from '../../../infra/prisma/prisma-client';
import { AdminConstants } from '../admin.constants';
import { ProductImageDto } from './product-image.dto';

/**
 * Where a product stands, derived from `isActive` and `publishedAt` so the portal never has to
 * work it out: on sale, waiting for its publish time, never published, or switched off.
 */
export enum ProductListingStatus {
  Published = 'PUBLISHED',
  Scheduled = 'SCHEDULED',
  Draft = 'DRAFT',
  Inactive = 'INACTIVE',
}

export class AdminProductQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    maxLength: AdminConstants.MaxCatalogSearchLength,
    description: 'Part of the English or Bangla name, the slug, or a variant SKU (case ignored).',
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(AdminConstants.MaxCatalogSearchLength)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: ProductListingStatus })
  @IsOptional()
  @IsEnum(ProductListingStatus)
  status?: ProductListingStatus;
}

/** One row of the staff product list. */
export class AdminProductSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() nameEn!: string;
  @ApiProperty() nameBn!: string;
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty() categoryNameEn!: string;
  @ApiProperty({ enum: ProductListingStatus }) status!: ProductListingStatus;
  @ApiProperty({ description: 'Active variants only' }) variantCount!: number;
  @ApiPropertyOptional({ nullable: true, description: 'Cheapest active variant, in poysha' })
  fromPricePoysha!: number | null;
  @ApiPropertyOptional({ nullable: true }) imageUrl!: string | null;
  @ApiProperty() updatedAt!: Date;
}

/** A variant as staff edit it: inactive ones included, prices in poysha. */
export class AdminVariantDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() nameEn!: string;
  @ApiProperty() nameBn!: string;
  @ApiProperty() pricePoysha!: number;
  @ApiPropertyOptional({ nullable: true }) compareAtPricePoysha!: number | null;
  @ApiPropertyOptional({ nullable: true }) weightGrams!: number | null;
  @ApiProperty() unitLabel!: string;
  @ApiProperty() isDefault!: boolean;
  @ApiProperty() isActive!: boolean;
}

/** Everything the edit screen needs about one product, whatever its status. */
export class AdminProductDetailDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() nameEn!: string;
  @ApiProperty() nameBn!: string;
  @ApiPropertyOptional({ nullable: true }) descriptionEn!: string | null;
  @ApiPropertyOptional({ nullable: true }) descriptionBn!: string | null;
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty() categoryNameEn!: string;
  @ApiPropertyOptional({ nullable: true }) brand!: string | null;
  @ApiProperty({ enum: PricingMode }) pricingMode!: PricingMode;
  @ApiProperty() isPerishable!: boolean;
  @ApiPropertyOptional({ nullable: true }) shelfLifeHours!: number | null;
  @ApiProperty({ enum: StorageType }) storageType!: StorageType;
  @ApiPropertyOptional({ nullable: true }) maxDeliveryDistanceKm!: number | null;
  @ApiProperty({ enum: ProductListingStatus }) status!: ProductListingStatus;
  @ApiPropertyOptional({ nullable: true }) publishedAt!: Date | null;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: [AdminVariantDto] }) variants!: AdminVariantDto[];
  @ApiProperty({ type: [ProductImageDto] }) images!: ProductImageDto[];
}

/** A category as staff manage it: inactive ones included, flat, parent by id. */
export class AdminCategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() nameEn!: string;
  @ApiProperty() nameBn!: string;
  @ApiPropertyOptional({ nullable: true, format: 'uuid' }) parentId!: string | null;
  @ApiPropertyOptional({ nullable: true }) imageUrl!: string | null;
  @ApiProperty() sortOrder!: number;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ description: 'Products in this category, any status' }) productCount!: number;
}
