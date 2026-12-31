import { Injectable } from '@nestjs/common';
import { Category, Prisma } from '../../infra/prisma/prisma-client';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { readSellableStock } from '../inventory/sellable-stock';
import { CatalogConstants, ProductSort, ProductSortOption } from './catalog.constants';
import { categoryFamilyIds, inIdOrder } from './catalog.order';
import { ProductQueryDto } from './dto/product-query.dto';

/** Relations every product projection needs. */
const productInclude = {
  category: { select: { slug: true } },
  variants: {
    where: { isActive: true },
    orderBy: [{ isDefault: 'desc' }, { pricePoysha: 'asc' }],
  },
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
} satisfies Prisma.ProductInclude;

export type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

export interface ProductPage {
  items: ProductWithRelations[];
  total: number;
}

/** Ids of the variants at least one active hub can still sell. */
export type BuyableVariants = ReadonlySet<string>;

/**
 * Only published, active products are ever visible to the public catalog.
 * `publishedAt <= now` is evaluated per call, so a scheduled product goes live
 * without a restart.
 */
export const publishedProductWhere = (): Prisma.ProductWhereInput => ({
  isActive: true,
  publishedAt: { not: null, lte: new Date() },
});

/** Lists leave out a product with no size on sale: it has no price to show or sort by. */
const listedProductWhere = (): Prisma.ProductWhereInput => ({
  ...publishedProductWhere(),
  variants: { some: { isActive: true } },
});

type PriceSort = typeof ProductSortOption.PriceAscending | typeof ProductSortOption.PriceDescending;

const PRICE_DIRECTION: Record<PriceSort, Prisma.SortOrder> = {
  [ProductSortOption.PriceAscending]: 'asc',
  [ProductSortOption.PriceDescending]: 'desc',
};

const isPriceSort = (sort: ProductSort): sort is PriceSort => sort in PRICE_DIRECTION;

/**
 * Every order ends on the id. Products published together (an import, the seed) tie on the
 * first key, and Postgres may break a tie differently per query, which would repeat one product
 * on page two and never show another.
 */
const SORT_ORDER_BY: Record<
  Exclude<ProductSort, PriceSort>,
  Prisma.ProductOrderByWithRelationInput[]
> = {
  [ProductSortOption.Newest]: [{ publishedAt: 'desc' }, { id: 'asc' }],
  [ProductSortOption.NameAscending]: [{ nameEn: 'asc' }, { id: 'asc' }],
  // Relevance never reaches Prisma's orderBy: a ranked search resolves its own id order in
  // SQL and this list is re-sorted to match. Mapped to name so the type stays total and a
  // relevance sort with no search term still produces a stable page.
  [ProductSortOption.Relevance]: [{ nameEn: 'asc' }, { id: 'asc' }],
};

/**
 * Read-side persistence for the public catalog.
 *
 * Every method returns null on failure rather than throwing, so a database
 * fault becomes a value the service can turn into a 503.
 */
@Injectable()
export class CatalogRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(CatalogRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** All active categories, flat. The tree is assembled by CatalogMapper. */
  async findActiveCategories(): Promise<Category[] | null> {
    try {
      return await this.prisma.category.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CatalogRepository.findActiveCategories',
      );
      return null;
    }
  }

  async findPublishedProducts(query: ProductQueryDto): Promise<ProductPage | null> {
    try {
      const where = await this.buildProductWhere(query);

      if (isPriceSort(query.sort)) {
        return await this.findPageByPrice(where, query, PRICE_DIRECTION[query.sort]);
      }

      const [items, total] = await this.prisma.$transaction([
        this.prisma.product.findMany({
          where,
          include: productInclude,
          orderBy: SORT_ORDER_BY[query.sort],
          skip: query.skip,
          take: query.limit,
        }),
        this.prisma.product.count({ where }),
      ]);

      return { items, total };
    } catch (error) {
      this.logger.error(
        { err: error, categorySlug: query.categorySlug, page: query.page },
        'Exception occurred in CatalogRepository.findPublishedProducts',
      );
      return null;
    }
  }

  /**
   * One page of the products a search found, with the list's own filters applied to them.
   *
   * `rankedIds` is {@link searchProductIds}' answer, best match first. Its order is kept unless
   * the shopper asked for a price order. The rows are filtered before the page is cut, so the
   * total is what can be paged through and no page comes up short.
   */
  async findRankedProducts(
    rankedIds: string[],
    query: ProductQueryDto,
  ): Promise<ProductPage | null> {
    try {
      const where = { ...(await this.buildProductWhere(query)), id: { in: rankedIds } };

      if (isPriceSort(query.sort)) {
        return await this.findPageByPrice(where, query, PRICE_DIRECTION[query.sort]);
      }

      const found = await this.prisma.product.findMany({ where, select: { id: true } });
      const matches = inIdOrder(rankedIds, found).map((row) => row.id);
      const ids = matches.slice(query.skip, query.skip + query.limit);
      const products = await this.prisma.product.findMany({
        where: { id: { in: ids } },
        include: productInclude,
      });
      return { items: inIdOrder(ids, products), total: matches.length };
    } catch (error) {
      this.logger.error(
        { err: error, categorySlug: query.categorySlug, page: query.page },
        'Exception occurred in CatalogRepository.findRankedProducts',
      );
      return null;
    }
  }

  /**
   * One page ordered by each product's cheapest size on sale, the price its card shows.
   *
   * Prisma cannot order products by an aggregate of their variants, so the variants are grouped
   * by product and the page is cut from those groups. Read in one transaction with the count.
   */
  private async findPageByPrice(
    where: Prisma.ProductWhereInput,
    query: ProductQueryDto,
    direction: Prisma.SortOrder,
  ): Promise<ProductPage> {
    const [cheapest, total] = await this.prisma.$transaction([
      this.prisma.productVariant.groupBy({
        by: ['productId'],
        where: { isActive: true, product: where },
        orderBy: [{ _min: { pricePoysha: direction } }, { productId: 'asc' }],
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.product.count({ where }),
    ]);
    const ids = cheapest.map((group) => group.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      include: productInclude,
    });
    return { items: inIdOrder(ids, products), total };
  }

  /**
   * Returns the product, or null for both "not found" and "query failed" —
   * the service distinguishes them by first checking database availability.
   */
  async findPublishedProductBySlug(slug: string): Promise<ProductWithRelations | null> {
    try {
      return await this.prisma.product.findFirst({
        where: { ...publishedProductWhere(), slug },
        include: productInclude,
      });
    } catch (error) {
      this.logger.error(
        { err: error, slug },
        'Exception occurred in CatalogRepository.findPublishedProductBySlug',
      );
      return null;
    }
  }

  /** These products in the order given; one that is no longer on sale is left out. */
  async findListedProductsByIds(ids: string[]): Promise<ProductWithRelations[] | null> {
    try {
      const products = await this.prisma.product.findMany({
        where: { ...listedProductWhere(), id: { in: ids } },
        include: productInclude,
      });
      return inIdOrder(ids, products);
    } catch (error) {
      this.logger.error(
        { err: error, products: ids.length },
        'Exception occurred in CatalogRepository.findListedProductsByIds',
      );
      return null;
    }
  }

  /**
   * Which of these products' sizes can still be bought, by the same rule the cart applies.
   * Null when stock could not be read.
   */
  async findBuyableVariants(
    products: readonly ProductWithRelations[],
  ): Promise<BuyableVariants | null> {
    try {
      const variantIds = products.flatMap(({ variants }) => variants.map(({ id }) => id));
      const stock = await readSellableStock(this.prisma, variantIds, new Date());
      return new Set(stock.filter(({ units }) => units > 0).map(({ variantId }) => variantId));
    } catch (error) {
      this.logger.error(
        { err: error, products: products.length },
        'Exception occurred in CatalogRepository.findBuyableVariants',
      );
      return null;
    }
  }

  private async buildProductWhere(query: ProductQueryDto): Promise<Prisma.ProductWhereInput> {
    const where: Prisma.ProductWhereInput = listedProductWhere();

    if (query.categorySlug) {
      const categories = await this.prisma.category.findMany({
        where: { isActive: true },
        select: { id: true, slug: true, parentId: true },
      });
      where.categoryId = { in: categoryFamilyIds(categories, query.categorySlug) };
    }

    if (query.perishableOnly) {
      where.isPerishable = true;
    }

    if (query.onOffer) {
      where.variants = {
        some: {
          isActive: true,
          compareAtPricePoysha: { gt: this.prisma.productVariant.fields.pricePoysha },
        },
      };
    }

    return where;
  }

  /**
   * Product ids matching a search term, best match first.
   *
   * Raw SQL because the ranking cannot be expressed in Prisma: `ts_rank` over a `tsvector`,
   * unioned with a trigram similarity pass so a typo still finds the product. Two strategies
   * rather than one, because they fail in opposite directions — full-text handles word forms
   * and multi-word queries but not misspellings, and trigrams handle misspellings but rank a
   * long description poorly.
   *
   * A part of a name matches too, for a word still being typed: "খেজ" is not a word full-text
   * knows, and trigrams only look at the English name. `position` rather than `LIKE`, so a `%`
   * somebody types is only a percent sign.
   *
   * Bengali is indexed with the `simple` configuration. Postgres ships no Bengali stemmer, and
   * `english` would mangle Bengali tokens; `simple` just lowercases and splits, which is
   * exactly right for a language it does not understand.
   *
   * Returns ids only. Hydration stays in Prisma so the include, the mapper and the published
   * filter have one definition each.
   */
  async searchProductIds(term: string): Promise<string[] | null> {
    try {
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT p.id
        FROM products p
        WHERE p.is_active = true
          AND p.published_at IS NOT NULL
          AND p.published_at <= now()
          AND (
            p.search_vector @@ websearch_to_tsquery('simple', ${term})
            OR similarity(p.name_en, ${term}) >= ${CatalogConstants.TrigramThreshold}
            OR similarity(coalesce(p.brand, ''), ${term}) >= ${CatalogConstants.TrigramThreshold}
            OR position(lower(${term}) in lower(p.name_en)) > 0
            OR position(${term} in p.name_bn) > 0
          )
        ORDER BY
          -- Exact full-text rank first, then fuzzy closeness. A product whose NAME matches
          -- outranks one that merely mentions the word in its description, because the
          -- vector is weighted A for names and C for descriptions.
          ts_rank(p.search_vector, websearch_to_tsquery('simple', ${term})) DESC,
          GREATEST(
            similarity(p.name_en, ${term}),
            similarity(coalesce(p.brand, ''), ${term})
          ) DESC,
          p.published_at DESC,
          p.id
        LIMIT ${CatalogConstants.MaxSearchCandidates}
      `;

      return rows.map((row) => row.id);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in CatalogRepository.searchProductIds');
      return null;
    }
  }
}
