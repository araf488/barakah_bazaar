import { PinoLogger } from 'nestjs-pino';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { createMockLogger } from '../../../test/support/mocks';
import { AdminCatalogQueryRepository } from './admin-catalog-query.repository';

describe('AdminCatalogQueryRepository', () => {
  let prisma: {
    $transaction: jest.Mock;
    product: { findMany: jest.Mock; count: jest.Mock; findUnique: jest.Mock };
    category: { findMany: jest.Mock };
  };
  let logger: jest.Mocked<PinoLogger>;
  let repository: AdminCatalogQueryRepository;

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn((calls: unknown[]) => Promise.all(calls)),
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
      },
      category: { findMany: jest.fn().mockResolvedValue([]) },
    };
    logger = createMockLogger();
    repository = new AdminCatalogQueryRepository(prisma as unknown as PrismaService, logger);
  });

  describe('findProductPage', () => {
    it('reads the page and the total together, most recently changed first', async () => {
      prisma.product.count.mockResolvedValue(42);

      await expect(repository.findProductPage({ isActive: true }, 20, 20)).resolves.toEqual({
        items: [],
        total: 42,
      });
      const args = prisma.product.findMany.mock.calls[0][0];
      expect(args).toMatchObject({ where: { isActive: true }, skip: 20, take: 20 });
      expect(args.orderBy).toEqual([{ updatedAt: 'desc' }, { id: 'asc' }]);
      expect(prisma.product.count).toHaveBeenCalledWith({ where: { isActive: true } });
    });

    it('prices from active variants only, and fetches just the first image', async () => {
      await repository.findProductPage({}, 0, 20);

      const include = prisma.product.findMany.mock.calls[0][0].include;
      expect(include.variants).toEqual({
        where: { isActive: true },
        select: { pricePoysha: true },
      });
      expect(include.images).toMatchObject({ take: 1 });
    });

    it('returns null and logs when the page cannot be read', async () => {
      prisma.$transaction.mockRejectedValue(new Error('connection reset'));

      await expect(repository.findProductPage({}, 0, 20)).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('findProductDetail', () => {
    it('reads every variant, default first, and every image, primary first', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'p1' });

      await expect(repository.findProductDetail('p1')).resolves.toEqual({ id: 'p1' });
      const include = prisma.product.findUnique.mock.calls[0][0].include;
      expect(include.variants).toEqual({ orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
      expect(include.images).toEqual({ orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] });
    });

    it('is undefined for a product that does not exist, null when the read fails', async () => {
      prisma.product.findUnique.mockResolvedValue(null);
      await expect(repository.findProductDetail('missing')).resolves.toBeUndefined();

      prisma.product.findUnique.mockRejectedValue(new Error('boom'));
      await expect(repository.findProductDetail('p1')).resolves.toBeNull();
      expect(logger.error.mock.calls[0][0]).toMatchObject({ productId: 'p1' });
    });
  });

  describe('findCategories', () => {
    it('reads every category, inactive ones too, with their product counts', async () => {
      await repository.findCategories();

      const args = prisma.category.findMany.mock.calls[0][0];
      expect(args.where).toBeUndefined();
      expect(args.include).toEqual({ _count: { select: { products: true } } });
      expect(args.orderBy).toEqual([{ sortOrder: 'asc' }, { nameEn: 'asc' }]);
    });

    it('returns null when the read fails', async () => {
      prisma.category.findMany.mockRejectedValue(new Error('boom'));

      await expect(repository.findCategories()).resolves.toBeNull();
    });
  });
});
