import { Category } from '../../infra/prisma/prisma-client';
import { Money } from '../../common/money/money';
import {
  CategoryResponseDto,
  ProductDetailDto,
  ProductHandlingDto,
  ProductImageDto,
  ProductListItemDto,
  ProductVariantDto,
  ProductRatingDto,
} from './dto/catalog-response.dto';
import { BuyableVariants, ProductWithRelations } from './catalog.repository';

type VariantRow = ProductWithRelations['variants'][number];

const PERCENT = 100n;

/**
 * Prisma rows to API DTOs.
 *
 * This is where BigInt poysha becomes a JSON-safe number: every price stays an
 * integer in the payload, and the formatted string is added alongside it so no
 * client has to guess the currency layout.
 */
export const CatalogMapper = {
  /** Assembles the flat category rows into a tree, preserving sort order. */
  toCategoryTree(categories: readonly Category[]): CategoryResponseDto[] {
    const nodes = new Map<string, CategoryResponseDto>(
      categories.map((category) => [category.id, CatalogMapper.toCategoryNode(category)]),
    );

    const roots: CategoryResponseDto[] = [];

    categories.forEach((category) => {
      const node = nodes.get(category.id);
      if (!node) {
        return;
      }
      // A child whose parent is inactive (and so absent) is promoted to a root
      // rather than dropped — hiding a whole subtree over one flag is worse.
      const parent = category.parentId ? nodes.get(category.parentId) : undefined;
      (parent ? parent.children : roots).push(node);
    });

    return roots;
  },

  /**
   * `buyable` holds the variants a hub can still sell, or null when stock could not be read. A
   * product whose stock is unknown is offered: the cart checks again before anything is promised.
   */
  toProductListItem(
    product: ProductWithRelations,
    buyable: BuyableVariants | null,
  ): ProductListItemDto {
    const cheapest = CatalogMapper.cheapestVariant(product);
    const fromPrice = cheapest?.pricePoysha ?? 0n;
    const savings = product.variants.map((variant) => CatalogMapper.savingPercent(variant));
    const primary = product.images.at(0);

    return {
      id: product.id,
      slug: product.slug,
      nameEn: product.nameEn,
      nameBn: product.nameBn,
      brand: product.brand,
      pricingMode: product.pricingMode,
      fromPricePoysha: Money.toJsonNumber(fromPrice),
      fromPriceFormatted: Money.format(fromPrice),
      fromCompareAtPricePoysha:
        cheapest && CatalogMapper.savingPercent(cheapest) > 0 && cheapest.compareAtPricePoysha
          ? Money.toJsonNumber(cheapest.compareAtPricePoysha)
          : null,
      topSavingPercent: Math.max(0, ...savings) || null,
      sizeCount: product.variants.length,
      inStock: product.variants.some((variant) => CatalogMapper.isBuyable(variant, buyable)),
      primaryImage: primary ? CatalogMapper.toImageDto(primary) : null,
      handling: CatalogMapper.toHandlingDto(product),
      rating: CatalogMapper.toRatingDto(product),
    };
  },

  /**
   * The denormalised rating, divided at the edge.
   *
   * Sum and count are stored rather than an average so the number cannot drift from the
   * reviews it summarises; the division happens here, once, for display. A product with no
   * published reviews reports null rather than 0 — zero stars is a rating, "not yet rated" is
   * not, and a storefront that renders them the same punishes every new product.
   */
  toRatingDto(product: { ratingSum: number; ratingCount: number }): ProductRatingDto {
    return {
      average: product.ratingCount === 0 ? null : product.ratingSum / product.ratingCount,
      count: product.ratingCount,
    };
  },

  toProductDetail(
    product: ProductWithRelations,
    buyable: BuyableVariants | null,
  ): ProductDetailDto {
    return {
      ...CatalogMapper.toProductListItem(product, buyable),
      descriptionEn: product.descriptionEn,
      descriptionBn: product.descriptionBn,
      categorySlug: product.category.slug,
      variants: product.variants.map((variant) => CatalogMapper.toVariantDto(variant, buyable)),
      images: product.images.map((image) => CatalogMapper.toImageDto(image)),
    };
  },

  toVariantDto(variant: VariantRow, buyable: BuyableVariants | null): ProductVariantDto {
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
      priceFormatted: Money.format(variant.pricePoysha),
      weightGrams: variant.weightGrams,
      unitLabel: variant.unitLabel,
      isDefault: variant.isDefault,
      inStock: CatalogMapper.isBuyable(variant, buyable),
    };
  },

  toImageDto(image: ProductWithRelations['images'][number]): ProductImageDto {
    return { url: image.url, altText: image.altText, isPrimary: image.isPrimary };
  },

  toHandlingDto(product: ProductWithRelations): ProductHandlingDto {
    return {
      isPerishable: product.isPerishable,
      storageType: product.storageType,
      shelfLifeHours: product.shelfLifeHours,
      maxDeliveryDistanceKm: product.maxDeliveryDistanceKm,
    };
  },

  toCategoryNode(category: Category): CategoryResponseDto {
    return {
      id: category.id,
      slug: category.slug,
      nameEn: category.nameEn,
      nameBn: category.nameBn,
      imageUrl: category.imageUrl,
      sortOrder: category.sortOrder,
      children: [],
    };
  },

  isBuyable(variant: VariantRow, buyable: BuyableVariants | null): boolean {
    return buyable === null || buyable.has(variant.id);
  },

  /** Whole percent below the usual price, rounded down so a card never promises too much. */
  savingPercent({ pricePoysha, compareAtPricePoysha }: VariantRow): number {
    if (compareAtPricePoysha === null || compareAtPricePoysha <= pricePoysha) {
      return 0;
    }
    return Number(((compareAtPricePoysha - pricePoysha) * PERCENT) / compareAtPricePoysha);
  },

  /** The size a listing's "from" price is of, or undefined when none is on sale. */
  cheapestVariant(product: ProductWithRelations): VariantRow | undefined {
    return product.variants.reduce<VariantRow | undefined>(
      (low, variant) => (low && low.pricePoysha <= variant.pricePoysha ? low : variant),
      undefined,
    );
  },
} as const;
