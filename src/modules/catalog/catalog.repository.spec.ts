import { PinoLogger } from 'nestjs-pino';
import {
  categoryFixture,
  productFixture,
  variantFixture,
} from '../../../test/support/catalog-fixtures';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { createMockLogger } from '../../../test/support/mocks';
import { ProductSortOption } from './catalog.constants';
import { CatalogRepository } from './catalog.repository';
import { ProductQueryDto } from './dto/product-query.dto';

const buildQuery = (overrides: Partial<ProductQueryDto> = {}): ProductQueryDto =>
  Object.assign(new ProductQueryDto(), overrides);

describe('CatalogRepository', () => {
  let prisma: {
    category: { findMany: jest.Mock };
    product: { findMany: jest.Mock; count: jest.Mock; findFirst: jest.Mock };
    productVariant: { groupBy: jest.Mock; fields: { pricePoysha: string } };
    inventory: { findMany: jest.Mock };
    inventoryBatch: { groupBy: jest.Mock };
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
  };
  let logger: jest.Mocked<PinoLogger>;
  let repository: CatalogRepository;

  beforeEach(() => {
    prisma = {
      category: { findMany: jest.fn() },
      product: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
      productVariant: { groupBy: jest.fn(), fields: { pricePoysha: 'the price column' } },
      inventory: { findMany: jest.fn() },
      inventoryBatch: { groupBy: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
    };
    logger = createMockLogger();
    repository = new CatalogRepository(prisma as unknown as PrismaService, logger);
  });

  describe('findActiveCategories', () => {
    it('returns the rows it read', async () => {
      const rows = [categoryFixture()];
      prisma.category.findMany.mockResolvedValue(rows);

      await expect(repository.findActiveCategories()).resolves.toEqual(rows);
    });

    it('reads only active categories', async () => {
      prisma.category.findMany.mockResolvedValue([]);

      await repository.findActiveCategories();

      expect(prisma.category.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { isActive: true } }),
      );
    });

    it('returns null instead of throwing when the query fails', async () => {
      prisma.category.findMany.mockRejectedValue(new Error('connection refused'));

      await expect(repository.findActiveCategories()).resolves.toBeNull();
    });
  });

  describe('findPublishedProducts', () => {
    const stubTransaction = (items: unknown[], total: number): void => {
      prisma.$transaction.mockResolvedValue([items, total]);
    };

    it('returns the page and its total', async () => {
      stubTransaction([productFixture()], 1);

      const page = await repository.findPublishedProducts(buildQuery());

      expect(page).toEqual({ items: [productFixture()], total: 1 });
    });

    it('reads the page and the count in one transaction, so they cannot disagree', async () => {
      stubTransaction([], 0);

      await repository.findPublishedProducts(buildQuery());

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('restricts to active, published products', async () => {
      stubTransaction([], 0);

      await repository.findPublishedProducts(buildQuery());

      const findArgs = prisma.product.findMany.mock.calls[0][0];
      expect(findArgs.where.isActive).toBe(true);
      expect(findArgs.where.publishedAt.not).toBeNull();
      expect(findArgs.where.publishedAt.lte).toBeInstanceOf(Date);
    });

    it('leaves out a product with no size on sale, which has no price to show', async () => {
      stubTransaction([], 0);

      await repository.findPublishedProducts(buildQuery());

      const listed = { some: { isActive: true } };
      expect(prisma.product.findMany.mock.calls[0][0].where.variants).toEqual(listed);
      expect(prisma.product.count.mock.calls[0][0].where.variants).toEqual(listed);
    });

    it('filters by a category and the ones beneath it', async () => {
      stubTransaction([], 0);
      prisma.category.findMany.mockResolvedValue([
        { id: 'c-dairy', slug: 'dairy', parentId: null },
        { id: 'c-doi', slug: 'doi', parentId: 'c-dairy' },
        { id: 'c-dates', slug: 'dates', parentId: null },
      ]);

      await repository.findPublishedProducts(buildQuery({ categorySlug: 'dairy' }));

      expect(prisma.category.findMany.mock.calls[0][0].where).toEqual({ isActive: true });
      expect(prisma.product.findMany.mock.calls[0][0].where.categoryId).toEqual({
        in: ['c-dairy', 'c-doi'],
      });
    });

    it('matches nothing, rather than everything, for a category that is not there', async () => {
      stubTransaction([], 0);
      prisma.category.findMany.mockResolvedValue([]);

      await repository.findPublishedProducts(buildQuery({ categorySlug: 'gone' }));

      expect(prisma.product.findMany.mock.calls[0][0].where.categoryId).toEqual({ in: [] });
    });

    it('returns null when the categories could not be read', async () => {
      prisma.category.findMany.mockRejectedValue(new Error('connection refused'));

      await expect(
        repository.findPublishedProducts(buildQuery({ categorySlug: 'doi' })),
      ).resolves.toBeNull();
    });

    it.each([
      [ProductSortOption.PriceAscending, 'asc'],
      [ProductSortOption.PriceDescending, 'desc'],
    ])('orders %s by the cheapest size on sale', async (sort, direction) => {
      prisma.$transaction.mockResolvedValue([[{ productId: 'p2' }, { productId: 'p1' }], 9]);
      // Postgres answers `IN (...)` in its own order; the page must keep the price order.
      prisma.product.findMany.mockResolvedValue([
        productFixture({ id: 'p1' }),
        productFixture({ id: 'p2' }),
      ]);

      const page = await repository.findPublishedProducts(buildQuery({ sort, page: 2, limit: 2 }));

      const groupArgs = prisma.productVariant.groupBy.mock.calls[0][0];
      expect(groupArgs.orderBy).toEqual([
        { _min: { pricePoysha: direction } },
        { productId: 'asc' },
      ]);
      expect(groupArgs.where.isActive).toBe(true);
      expect(groupArgs.where.product.isActive).toBe(true);
      expect([groupArgs.skip, groupArgs.take]).toEqual([2, 2]);
      expect(page?.items.map((item) => item.id)).toEqual(['p2', 'p1']);
      expect(page?.total).toBe(9);
    });

    it('returns null when a price-ordered page cannot be read', async () => {
      prisma.$transaction.mockRejectedValue(new Error('connection refused'));

      await expect(
        repository.findPublishedProducts(buildQuery({ sort: ProductSortOption.PriceAscending })),
      ).resolves.toBeNull();
    });

    it('filters to perishables when asked', async () => {
      stubTransaction([], 0);

      await repository.findPublishedProducts(buildQuery({ perishableOnly: true }));

      expect(prisma.product.findMany.mock.calls[0][0].where.isPerishable).toBe(true);
    });

    it('keeps to products with a size below its usual price when asked', async () => {
      stubTransaction([], 0);

      await repository.findPublishedProducts(buildQuery({ onOffer: true }));

      expect(prisma.product.findMany.mock.calls[0][0].where).toMatchObject({
        isActive: true,
        variants: {
          some: { isActive: true, compareAtPricePoysha: { gt: 'the price column' } },
        },
      });
    });

    it('applies the page offset derived from page and limit', async () => {
      stubTransaction([], 0);

      await repository.findPublishedProducts(buildQuery({ page: 3, limit: 20 }));

      const findArgs = prisma.product.findMany.mock.calls[0][0];
      expect(findArgs.skip).toBe(40);
      expect(findArgs.take).toBe(20);
    });

    it('orders newest-first by default, ties settled by id so pages never overlap', async () => {
      stubTransaction([], 0);

      await repository.findPublishedProducts(buildQuery({ sort: ProductSortOption.Newest }));

      expect(prisma.product.findMany.mock.calls[0][0].orderBy).toEqual([
        { publishedAt: 'desc' },
        { id: 'asc' },
      ]);
    });

    it('returns null instead of throwing when the transaction fails', async () => {
      prisma.$transaction.mockRejectedValue(new Error('connection refused'));

      await expect(repository.findPublishedProducts(buildQuery())).resolves.toBeNull();
    });

    it('logs a query failure with the exception object', async () => {
      const failure = new Error('connection refused');
      prisma.$transaction.mockRejectedValue(failure);

      await repository.findPublishedProducts(buildQuery());

      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ err: failure }),
        'Exception occurred in CatalogRepository.findPublishedProducts',
      );
    });
  });

  describe('findBuyableVariants', () => {
    const line = (variantId: string, quantityOnHand: number, quantityReserved = 0) => ({
      warehouseId: 'hub-1',
      variantId,
      quantityOnHand,
      quantityReserved,
    });

    it('names the sizes some hub can still sell, not the promised, expired or unstocked ones', async () => {
      const variants = ['free', 'promised', 'expired', 'never-stocked'].map((id) =>
        variantFixture({ id }),
      );
      prisma.inventory.findMany.mockResolvedValue([
        line('free', 3, 1),
        line('promised', 2, 2),
        line('expired', 4),
      ]);
      prisma.inventoryBatch.groupBy.mockResolvedValue([
        { warehouseId: 'hub-1', variantId: 'expired', _sum: { quantity: 4 } },
      ]);

      const buyable = await repository.findBuyableVariants([productFixture({ variants })]);

      expect(buyable).toEqual(new Set(['free']));
    });

    it('asks nothing of the database for an empty page', async () => {
      await expect(repository.findBuyableVariants([])).resolves.toEqual(new Set());
      expect(prisma.inventory.findMany).not.toHaveBeenCalled();
    });

    it('returns null and logs when stock cannot be read', async () => {
      const failure = new Error('connection lost');
      prisma.inventory.findMany.mockRejectedValue(failure);

      await expect(repository.findBuyableVariants([productFixture()])).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledWith(
        { err: failure, products: 1 },
        'Exception occurred in CatalogRepository.findBuyableVariants',
      );
    });
  });

  describe('searchProductIds', () => {
    it('returns the ids in the order the ranking gave', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'p2' }, { id: 'p1' }]);

      await expect(repository.searchProductIds('almond')).resolves.toEqual(['p2', 'p1']);
    });

    it('returns null instead of throwing when the ranking fails', async () => {
      prisma.$queryRaw.mockRejectedValue(new Error('connection refused'));

      await expect(repository.searchProductIds('almond')).resolves.toBeNull();
    });
  });

  describe('findRankedProducts', () => {
    const rows = (...ids: string[]) => ids.map((id) => productFixture({ id }));

    it('keeps the ranking, drops what a filter removed, and counts what is left', async () => {
      // Postgres answers `IN (...)` in its own order both times.
      prisma.product.findMany
        .mockResolvedValueOnce([{ id: 'p1' }, { id: 'p3' }, { id: 'p4' }])
        .mockResolvedValueOnce(rows('p1', 'p4'));

      const page = await repository.findRankedProducts(
        ['p4', 'gone', 'p1', 'p3'],
        buildQuery({ perishableOnly: true, limit: 2 }),
      );

      const filter = prisma.product.findMany.mock.calls[0][0].where;
      expect(filter).toMatchObject({
        id: { in: ['p4', 'gone', 'p1', 'p3'] },
        isPerishable: true,
        isActive: true,
      });
      expect(prisma.product.findMany.mock.calls[1][0].where).toEqual({ id: { in: ['p4', 'p1'] } });
      expect(page?.items.map((item) => item.id)).toEqual(['p4', 'p1']);
      expect(page?.total).toBe(3);
    });

    it('cuts later pages from the same ranking', async () => {
      prisma.product.findMany
        .mockResolvedValueOnce([{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }])
        .mockResolvedValueOnce(rows('p3'));

      await repository.findRankedProducts(['p1', 'p2', 'p3'], buildQuery({ page: 2, limit: 2 }));

      expect(prisma.product.findMany.mock.calls[1][0].where).toEqual({ id: { in: ['p3'] } });
    });

    it('orders by price instead when asked, among the matches only', async () => {
      prisma.$transaction.mockResolvedValue([[{ productId: 'p1' }], 1]);
      prisma.product.findMany.mockResolvedValue(rows('p1'));

      await repository.findRankedProducts(
        ['p2', 'p1'],
        buildQuery({ sort: ProductSortOption.PriceAscending }),
      );

      expect(prisma.productVariant.groupBy.mock.calls[0][0].where.product.id).toEqual({
        in: ['p2', 'p1'],
      });
    });

    it('returns null instead of throwing when the products cannot be read', async () => {
      prisma.product.findMany.mockRejectedValue(new Error('connection refused'));

      await expect(repository.findRankedProducts(['p1'], buildQuery())).resolves.toBeNull();
    });
  });

  describe('findListedProductsByIds', () => {
    it('reads only products on sale and keeps the order asked for', async () => {
      prisma.product.findMany.mockResolvedValue([
        productFixture({ id: 'p1' }),
        productFixture({ id: 'p3' }),
      ]);

      const products = await repository.findListedProductsByIds(['p3', 'gone', 'p1']);

      expect(products?.map((product) => product.id)).toEqual(['p3', 'p1']);
      expect(prisma.product.findMany.mock.calls[0][0].where).toMatchObject({
        id: { in: ['p3', 'gone', 'p1'] },
        isActive: true,
        variants: { some: { isActive: true } },
      });
    });

    it('returns null when they cannot be read', async () => {
      prisma.product.findMany.mockRejectedValue(new Error('connection refused'));
      await expect(repository.findListedProductsByIds(['p1'])).resolves.toBeNull();
    });
  });

  describe('findPublishedProductBySlug', () => {
    it('returns the matching product', async () => {
      const product = productFixture();
      prisma.product.findFirst.mockResolvedValue(product);

      await expect(repository.findPublishedProductBySlug('premium-almonds')).resolves.toEqual(
        product,
      );
    });

    it('matches on the slug within the published filter', async () => {
      prisma.product.findFirst.mockResolvedValue(null);

      await repository.findPublishedProductBySlug('premium-almonds');

      const where = prisma.product.findFirst.mock.calls[0][0].where;
      expect(where.slug).toBe('premium-almonds');
      expect(where.isActive).toBe(true);
    });

    it('returns null when nothing matches', async () => {
      prisma.product.findFirst.mockResolvedValue(null);

      await expect(repository.findPublishedProductBySlug('missing')).resolves.toBeNull();
    });

    it('returns null instead of throwing when the query fails', async () => {
      prisma.product.findFirst.mockRejectedValue(new Error('connection refused'));

      await expect(repository.findPublishedProductBySlug('premium-almonds')).resolves.toBeNull();
    });
  });
});
