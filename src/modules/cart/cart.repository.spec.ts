import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { CartRepository } from './cart.repository';

describe('CartRepository', () => {
  let prisma: {
    inventory: { findMany: jest.Mock };
    inventoryBatch: { groupBy: jest.Mock };
  };
  let logger: jest.Mocked<PinoLogger>;
  let repository: CartRepository;

  const line = (warehouseId: string, quantityOnHand: number, quantityReserved = 0) => ({
    warehouseId,
    variantId: 'var-1',
    quantityOnHand,
    quantityReserved,
  });

  beforeEach(() => {
    prisma = {
      inventory: { findMany: jest.fn().mockResolvedValue([]) },
      inventoryBatch: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    logger = createMockLogger();
    repository = new CartRepository(prisma as unknown as PrismaService, logger);
  });

  describe('availableByVariant', () => {
    it('adds up what each hub can sell', async () => {
      prisma.inventory.findMany.mockResolvedValue([line('wh-1', 10, 4), line('wh-2', 3)]);

      const available = await repository.availableByVariant(['var-1']);

      expect([...(available ?? [])]).toEqual([['var-1', 9]]);
    });

    it('leaves expired units out', async () => {
      prisma.inventory.findMany.mockResolvedValue([line('wh-1', 10)]);
      prisma.inventoryBatch.groupBy.mockResolvedValue([
        { warehouseId: 'wh-1', variantId: 'var-1', _sum: { quantity: 8 } },
      ]);

      const available = await repository.availableByVariant(['var-1']);

      expect(available?.get('var-1')).toBe(2);
    });

    it('answers null and logs when the read fails', async () => {
      prisma.inventoryBatch.groupBy.mockRejectedValue(new Error('connection reset'));

      await expect(repository.availableByVariant(['var-1'])).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });
});
