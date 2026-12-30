import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { ProductImage } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AdminCatalogRepository } from './admin-catalog.repository';
import { AuditLogRepository } from './audit-log.repository';

const image: ProductImage = {
  id: 'img-1',
  productId: 'prod-1',
  url: 'https://images.test/products/prod-1/abc.jpg',
  altText: null,
  sortOrder: 0,
  isPrimary: true,
  createdAt: new Date('2026-12-31T00:00:00.000Z'),
};

describe('AdminCatalogRepository.countOtherImageUses', () => {
  let prisma: { productImage: { count: jest.Mock }; category: { count: jest.Mock } };
  let logger: jest.Mocked<PinoLogger>;
  let repository: AdminCatalogRepository;

  beforeEach(() => {
    prisma = {
      productImage: { count: jest.fn().mockResolvedValue(2) },
      category: { count: jest.fn().mockResolvedValue(1) },
    };
    logger = createMockLogger();
    repository = new AdminCatalogRepository(
      prisma as unknown as PrismaService,
      {} as unknown as AuditLogRepository,
      logger,
    );
  });

  it('adds up the other pictures and the categories showing the same file', async () => {
    await expect(repository.countOtherImageUses(image)).resolves.toBe(3);

    expect(prisma.productImage.count).toHaveBeenCalledWith({
      where: { url: 'https://images.test/products/prod-1/abc.jpg', id: { not: 'img-1' } },
    });
    expect(prisma.category.count).toHaveBeenCalledWith({
      where: { imageUrl: 'https://images.test/products/prod-1/abc.jpg' },
    });
  });

  it('answers null and logs when the database fails', async () => {
    prisma.category.count.mockRejectedValue(new Error('down'));

    await expect(repository.countOtherImageUses(image)).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
