import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { CartRepository } from './cart.repository';

describe('CartRepository', () => {
  let prisma: {
    inventory: { findMany: jest.Mock };
    inventoryBatch: { groupBy: jest.Mock };
    order: { findFirst: jest.Mock };
    cartItem: { upsert: jest.Mock };
    productVariant: { findMany: jest.Mock };
    $transaction: jest.Mock;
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
      order: { findFirst: jest.fn() },
      cartItem: { upsert: jest.fn().mockReturnValue('upsert') },
      productVariant: { findMany: jest.fn().mockResolvedValue([{ id: 'var-1' }]) },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    logger = createMockLogger();
    repository = new CartRepository(prisma as unknown as PrismaService, logger);
  });

  describe('findOrderedLines', () => {
    it('looks only among the customer’s own orders', async () => {
      prisma.order.findFirst.mockResolvedValue({ items: [{ variantId: 'var-1' }] });

      await expect(repository.findOrderedLines('u1', 'o1')).resolves.toEqual([
        { variantId: 'var-1' },
      ]);
      expect(prisma.order.findFirst.mock.calls[0][0].where).toEqual({ id: 'o1', userId: 'u1' });
    });

    it('tells an order that is not there from a failed read', async () => {
      prisma.order.findFirst.mockResolvedValue(null);
      await expect(repository.findOrderedLines('u1', 'o1')).resolves.toBeUndefined();

      prisma.order.findFirst.mockRejectedValue(new Error('connection reset'));
      await expect(repository.findOrderedLines('u1', 'o1')).resolves.toBeNull();
    });
  });

  describe('findOnSale', () => {
    it('looks only among what the shop shows and sells', async () => {
      await expect(repository.findOnSale(['var-1', 'var-2'])).resolves.toEqual([{ id: 'var-1' }]);
      expect(prisma.productVariant.findMany.mock.calls[0][0].where).toEqual({
        id: { in: ['var-1', 'var-2'] },
        isActive: true,
        product: { isActive: true, publishedAt: { not: null, lte: expect.any(Date) } },
      });
    });

    it('answers null and logs when the read fails', async () => {
      prisma.productVariant.findMany.mockRejectedValue(new Error('connection reset'));

      await expect(repository.findOnSale(['var-1'])).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('addItems', () => {
    const additions = [
      { variantId: 'var-1', quantity: 2, unitPricePoysha: 100n },
      { variantId: 'var-2', quantity: 1, unitPricePoysha: 200n },
    ];

    it('writes every line in one transaction, raising those already there', async () => {
      await expect(repository.addItems('c1', additions)).resolves.toBe(true);

      expect(prisma.$transaction).toHaveBeenCalledWith(['upsert', 'upsert']);
      expect(prisma.cartItem.upsert).toHaveBeenCalledWith({
        where: { cartId_variantId: { cartId: 'c1', variantId: 'var-1' } },
        create: { cartId: 'c1', variantId: 'var-1', quantity: 2, unitPricePoyshaAtAdd: 100n },
        update: { quantity: { increment: 2 } },
      });
    });

    it('answers false and logs when it could not be written', async () => {
      prisma.$transaction.mockRejectedValue(new Error('deadlock'));

      await expect(repository.addItems('c1', additions)).resolves.toBe(false);
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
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
