import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { WishlistRepository } from './wishlist.repository';

describe('WishlistRepository', () => {
  let prisma: {
    product: { findFirst: jest.Mock };
    wishlistItem: { findMany: jest.Mock; upsert: jest.Mock; deleteMany: jest.Mock };
  };
  let logger: jest.Mocked<PinoLogger>;
  let repository: WishlistRepository;

  beforeEach(() => {
    prisma = {
      product: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }) },
      wishlistItem: {
        findMany: jest.fn().mockResolvedValue([{ productId: 'p2' }, { productId: 'p1' }]),
        upsert: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    logger = createMockLogger();
    repository = new WishlistRepository(prisma as unknown as PrismaService, logger);
  });

  it('finds a product by its address, and tells a missing one from a failed read', async () => {
    await expect(repository.findProductId('dates')).resolves.toBe('p1');
    expect(prisma.product.findFirst).toHaveBeenCalledWith({
      where: {
        slug: 'dates',
        isActive: true,
        publishedAt: { not: null, lte: expect.any(Date) },
      },
      select: { id: true },
    });

    prisma.product.findFirst.mockResolvedValue(null);
    await expect(repository.findProductId('nope')).resolves.toBeUndefined();

    prisma.product.findFirst.mockRejectedValue(new Error('down'));
    await expect(repository.findProductId('dates')).resolves.toBeNull();
  });

  it('reads one customer’s saved products, newest first', async () => {
    await expect(repository.findProductIds('u1')).resolves.toEqual(['p2', 'p1']);
    expect(prisma.wishlistItem.findMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      orderBy: [{ createdAt: 'desc' }, { productId: 'asc' }],
      select: { productId: true },
    });
  });

  it('saves without moving one that is already there', async () => {
    await expect(repository.add('u1', 'p1')).resolves.toBe(true);
    expect(prisma.wishlistItem.upsert).toHaveBeenCalledWith({
      where: { userId_productId: { userId: 'u1', productId: 'p1' } },
      create: { userId: 'u1', productId: 'p1' },
      update: {},
    });
  });

  it('removes only that customer’s row', async () => {
    await expect(repository.remove('u1', 'p1')).resolves.toBe(true);
    expect(prisma.wishlistItem.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', productId: 'p1' },
    });
  });

  it('turns a database fault into a value and logs it', async () => {
    const down = new Error('connection reset');
    prisma.wishlistItem.findMany.mockRejectedValue(down);
    prisma.wishlistItem.upsert.mockRejectedValue(down);
    prisma.wishlistItem.deleteMany.mockRejectedValue(down);

    await expect(repository.findProductIds('u1')).resolves.toBeNull();
    await expect(repository.add('u1', 'p1')).resolves.toBe(false);
    await expect(repository.remove('u1', 'p1')).resolves.toBe(false);
    expect(logger.error).toHaveBeenCalledTimes(3);
  });
});
