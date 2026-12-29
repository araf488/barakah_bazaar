import { Prisma } from '../../infra/prisma/prisma-client';
import {
  lockStockLevels,
  readExpiredUnits,
  readSellableStock,
  sellableUnits,
} from './sellable-stock';

const NOW = new Date('2026-12-28T06:00:00.000Z');

// What the queries select is proved against Postgres in test/expired-stock.e2e-spec.ts.
describe('sellable stock', () => {
  let client: {
    inventory: { findMany: jest.Mock };
    inventoryBatch: { groupBy: jest.Mock };
    $queryRaw: jest.Mock;
  };

  const tx = (): Prisma.TransactionClient => client as unknown as Prisma.TransactionClient;
  const expiredBatch = (warehouseId: string, variantId: string, quantity: number) => ({
    warehouseId,
    variantId,
    _sum: { quantity },
  });

  beforeEach(() => {
    client = {
      inventory: { findMany: jest.fn().mockResolvedValue([]) },
      inventoryBatch: { groupBy: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
  });

  describe('sellableUnits', () => {
    it.each([
      ['nothing reserved or expired', { onHand: 10, reserved: 0, expired: 0 }, 10],
      ['some of each', { onHand: 10, reserved: 3, expired: 4 }, 3],
      ['everything expired', { onHand: 10, reserved: 0, expired: 10 }, 0],
      ['reserved units that have since expired', { onHand: 10, reserved: 6, expired: 8 }, 0],
    ])('with %s', (_name, levels, units) => {
      expect(sellableUnits(levels)).toBe(units);
    });
  });

  describe('readExpiredUnits', () => {
    it('sums batches with units left that have expired by now, per hub and variant', async () => {
      client.inventoryBatch.groupBy.mockResolvedValue([
        expiredBatch('wh-1', 'var-1', 4),
        expiredBatch('wh-2', 'var-1', 1),
      ]);

      const expired = await readExpiredUnits(tx(), ['wh-1', 'wh-2'], ['var-1'], NOW);

      expect([...expired]).toEqual([
        ['wh-1:var-1', 4],
        ['wh-2:var-1', 1],
      ]);
      expect(client.inventoryBatch.groupBy).toHaveBeenCalledWith({
        by: ['warehouseId', 'variantId'],
        where: {
          warehouseId: { in: ['wh-1', 'wh-2'] },
          variantId: { in: ['var-1'] },
          quantity: { gt: 0 },
          expiresAt: { lte: NOW },
        },
        _sum: { quantity: true },
      });
    });
  });

  describe('readSellableStock', () => {
    it('leaves expired and reserved units out of each hub on its own', async () => {
      client.inventory.findMany.mockResolvedValue([
        { warehouseId: 'wh-1', variantId: 'var-1', quantityOnHand: 10, quantityReserved: 2 },
        { warehouseId: 'wh-2', variantId: 'var-1', quantityOnHand: 5, quantityReserved: 3 },
      ]);
      client.inventoryBatch.groupBy.mockResolvedValue([expiredBatch('wh-2', 'var-1', 4)]);

      await expect(readSellableStock(tx(), ['var-1'], NOW)).resolves.toEqual([
        { warehouseId: 'wh-1', variantId: 'var-1', units: 8 },
        { warehouseId: 'wh-2', variantId: 'var-1', units: 0 },
      ]);
    });

    it('reads active hubs only', async () => {
      await readSellableStock(tx(), ['var-1'], NOW);

      expect(client.inventory.findMany.mock.calls[0][0].where).toEqual({
        variantId: { in: ['var-1'] },
        warehouse: { isActive: true },
      });
    });

    it('asks the database nothing for an empty basket', async () => {
      await expect(readSellableStock(tx(), [], NOW)).resolves.toEqual([]);

      expect(client.inventory.findMany).not.toHaveBeenCalled();
      expect(client.inventoryBatch.groupBy).not.toHaveBeenCalled();
    });
  });

  describe('lockStockLevels', () => {
    it('answers the levels of each variant the hub stocks', async () => {
      client.$queryRaw.mockResolvedValue([
        { variantId: 'var-1', onHand: 10, reserved: 2 },
        { variantId: 'var-2', onHand: 5, reserved: 0 },
      ]);
      client.inventoryBatch.groupBy.mockResolvedValue([expiredBatch('wh-1', 'var-2', 5)]);

      const levels = await lockStockLevels(tx(), 'wh-1', ['var-1', 'var-2', 'var-3'], NOW);

      expect([...levels]).toEqual([
        ['var-1', { onHand: 10, reserved: 2, expired: 0 }],
        ['var-2', { onHand: 5, reserved: 0, expired: 5 }],
      ]);
    });

    it('takes the lock before it counts what has expired', async () => {
      await lockStockLevels(tx(), 'wh-1', ['var-1'], NOW);

      const [[parts]] = client.$queryRaw.mock.calls as [[string[]]];
      expect(parts.join('?')).toContain('FOR UPDATE');
      expect(client.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        client.inventoryBatch.groupBy.mock.invocationCallOrder[0],
      );
    });
  });
});
