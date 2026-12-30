import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AdminCatalogRepository } from './admin-catalog.repository';
import { AuditLogRepository } from './audit-log.repository';

const URL = 'https://images.test/products/prod-1/abc.jpg';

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

  it('adds up the pictures and categories showing the same file, without the one asking', async () => {
    await expect(repository.countOtherImageUses(URL, 'row-1')).resolves.toBe(3);

    expect(prisma.productImage.count).toHaveBeenCalledWith({
      where: { url: 'https://images.test/products/prod-1/abc.jpg', id: { not: 'row-1' } },
    });
    expect(prisma.category.count).toHaveBeenCalledWith({
      where: {
        imageUrl: 'https://images.test/products/prod-1/abc.jpg',
        id: { not: 'row-1' },
      },
    });
  });

  it('answers null and logs when the database fails', async () => {
    prisma.category.count.mockRejectedValue(new Error('down'));

    await expect(repository.countOtherImageUses(URL, 'row-1')).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
