import { Money } from '../../common/money/money';
import { Product, ProductImage, ProductVariant } from '../../infra/prisma/prisma-client';
import type {
  CategoryRow,
  ProductDetailRow,
  ProductSummaryRow,
} from './admin-catalog-query.repository';
import {
  AdminCategoryDto,
  AdminProductDetailDto,
  AdminProductSummaryDto,
  AdminVariantDto,
  ProductListingStatus,
} from './dto/admin-catalog-query.dto';
import { ProductImageDto } from './dto/product-image.dto';

/** Rows to the staff read contract, written out longhand so a new column is never published. */
export const AdminCatalogQueryMapper = {
  /** Switched off beats everything; then never published; then not yet; then on sale. */
  statusOf(product: Pick<Product, 'isActive' | 'publishedAt'>, now: Date): ProductListingStatus {
    if (!product.isActive) {
      return ProductListingStatus.Inactive;
    }
    if (!product.publishedAt) {
      return ProductListingStatus.Draft;
    }
    return product.publishedAt > now
      ? ProductListingStatus.Scheduled
      : ProductListingStatus.Published;
  },

  toSummary(row: ProductSummaryRow, now: Date): AdminProductSummaryDto {
    const prices = row.variants.map((variant) => variant.pricePoysha);
    const cheapest = prices.reduce<bigint | null>(
      (lowest, price) => (lowest === null || price < lowest ? price : lowest),
      null,
    );
    return {
      id: row.id,
      slug: row.slug,
      nameEn: row.nameEn,
      nameBn: row.nameBn,
      categoryId: row.categoryId,
      categoryNameEn: row.category.nameEn,
      status: AdminCatalogQueryMapper.statusOf(row, now),
      variantCount: row.variants.length,
      fromPricePoysha: cheapest === null ? null : Money.toJsonNumber(cheapest),
      imageUrl: row.images.at(0)?.url ?? null,
      updatedAt: row.updatedAt,
    };
  },

  toVariant(variant: ProductVariant): AdminVariantDto {
    return {
      id: variant.id,
      sku: variant.sku,
      nameEn: variant.nameEn,
      nameBn: variant.nameBn,
      pricePoysha: Money.toJsonNumber(variant.pricePoysha),
      compareAtPricePoysha:
        variant.compareAtPricePoysha === null
          ? null
          : Money.toJsonNumber(variant.compareAtPricePoysha),
      weightGrams: variant.weightGrams,
      unitLabel: variant.unitLabel,
      isDefault: variant.isDefault,
      isActive: variant.isActive,
    };
  },

  toImage(image: ProductImage): ProductImageDto {
    return {
      id: image.id,
      url: image.url,
      altText: image.altText,
      sortOrder: image.sortOrder,
      isPrimary: image.isPrimary,
      createdAt: image.createdAt,
    };
  },

  toDetail(row: ProductDetailRow, now: Date): AdminProductDetailDto {
    return {
      id: row.id,
      slug: row.slug,
      nameEn: row.nameEn,
      nameBn: row.nameBn,
      descriptionEn: row.descriptionEn,
      descriptionBn: row.descriptionBn,
      categoryId: row.categoryId,
      categoryNameEn: row.category.nameEn,
      brand: row.brand,
      pricingMode: row.pricingMode,
      isPerishable: row.isPerishable,
      shelfLifeHours: row.shelfLifeHours,
      storageType: row.storageType,
      maxDeliveryDistanceKm: row.maxDeliveryDistanceKm,
      status: AdminCatalogQueryMapper.statusOf(row, now),
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
      variants: row.variants.map((variant) => AdminCatalogQueryMapper.toVariant(variant)),
      images: row.images.map((image) => AdminCatalogQueryMapper.toImage(image)),
    };
  },

  toCategory(row: CategoryRow): AdminCategoryDto {
    return {
      id: row.id,
      slug: row.slug,
      nameEn: row.nameEn,
      nameBn: row.nameBn,
      parentId: row.parentId,
      imageUrl: row.imageUrl,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
      productCount: row._count.products,
    };
  },
} as const;
