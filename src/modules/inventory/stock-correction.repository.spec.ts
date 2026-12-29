import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditLogRepository } from '../admin/audit-log.repository';
import { StockCorrectionRepository, WriteOffData } from './stock-correction.repository';

const LINE = { variantId: 'var-1', quantityOnHand: 6 };
const AUDIT_ROW = { action: 'stock.changed' };
const writeOff: WriteOffData = {
  batchId: 'b-1',
  reason: 'EXPIRY',
  quantity: null,
  note: null,
  actorId: 'user-1',
};

// The locks themselves are proved against Postgres in test/inventory-stock.e2e-spec.ts.
describe('StockCorrectionRepository', () => {
  let tx: {
    $queryRaw: jest.Mock;
    inventory: { update: jest.Mock };
    inventoryBatch: Record<'findUnique' | 'findUniqueOrThrow' | 'groupBy' | 'update', jest.Mock>;
    stockMovement: { create: jest.Mock };
  };
  let prisma: { $transaction: jest.Mock };
  let auditLog: { appendWithin: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let repository: StockCorrectionRepository;
  const audit = jest.fn(() => AUDIT_ROW as never);

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn(),
      inventory: { update: jest.fn() },
      inventoryBatch: {
        findUnique: jest.fn().mockResolvedValue({ warehouseId: 'wh-1', variantId: 'var-1' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ quantity: 4 }),
        groupBy: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      stockMovement: { create: jest.fn() },
    };
    prisma = { $transaction: jest.fn((run: (client: unknown) => unknown) => run(tx)) };
    auditLog = { appendWithin: jest.fn() };
    logger = createMockLogger();
    audit.mockClear();
    repository = new StockCorrectionRepository(
      prisma as unknown as PrismaService,
      auditLog as unknown as AuditLogRepository,
      logger,
    );
  });

  describe('writeOffBatch', () => {
    beforeEach(() => {
      tx.$queryRaw
        .mockResolvedValueOnce([{ variantId: 'var-1', onHand: 10, reserved: 3 }])
        .mockResolvedValueOnce([LINE]);
    });

    const expectNothingWritten = () => {
      expect(tx.inventoryBatch.update).not.toHaveBeenCalled();
      expect(tx.inventory.update).not.toHaveBeenCalled();
      expect(tx.stockMovement.create).not.toHaveBeenCalled();
    };

    it('empties the batch, the total and the ledger by the same units', async () => {
      const result = await repository.writeOffBatch(writeOff);

      expect(result).toEqual({ kind: 'written-off', line: LINE });
      expect(tx.inventoryBatch.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: { quantity: { decrement: 4 } },
      });
      expect(tx.inventory.update.mock.calls[0][0].data).toEqual({
        quantityOnHand: { decrement: 4 },
      });
      expect(tx.stockMovement.create).toHaveBeenCalledWith({
        data: {
          warehouse: { connect: { id: 'wh-1' } },
          variant: { connect: { id: 'var-1' } },
          batch: { connect: { id: 'b-1' } },
          delta: -4,
          reason: 'EXPIRY',
          note: null,
          actorId: 'user-1',
        },
      });
    });

    it('takes part of the batch when told how much', async () => {
      await repository.writeOffBatch({ ...writeOff, quantity: 1 });

      expect(tx.stockMovement.create.mock.calls[0][0].data.delta).toBe(-1);
    });

    it('reads what is left only once it holds the stock row', async () => {
      await repository.writeOffBatch(writeOff);

      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.inventoryBatch.findUniqueOrThrow.mock.invocationCallOrder[0],
      );
    });

    it.each([
      ['an empty batch', null, 0],
      ['more than the batch holds', 5, 4],
    ])('refuses %s, writing nothing', async (_label, quantity, left) => {
      tx.inventoryBatch.findUniqueOrThrow.mockResolvedValue({ quantity: left });

      const result = await repository.writeOffBatch({ ...writeOff, quantity });

      expect(result).toEqual({ kind: 'batch-short', left });
      expectNothingWritten();
    });

    it('refuses units reserved by orders, writing nothing', async () => {
      tx.inventoryBatch.findUniqueOrThrow.mockResolvedValue({ quantity: 8 });

      const result = await repository.writeOffBatch(writeOff);

      expect(result).toEqual({
        kind: 'refused',
        refusal: { kind: 'not-enough', onHand: 10, reserved: 3 },
        units: 8,
      });
      expectNothingWritten();
    });

    it('answers undefined for an unknown batch, locking nothing', async () => {
      tx.inventoryBatch.findUnique.mockResolvedValue(null);

      await expect(repository.writeOffBatch(writeOff)).resolves.toBeUndefined();
      expect(tx.$queryRaw).not.toHaveBeenCalled();
    });
  });

  describe('setReorderLevel', () => {
    it('saves the level and its audit row, and answers the line', async () => {
      tx.$queryRaw
        .mockResolvedValueOnce([{ id: 'i-1', reorderLevel: null }])
        .mockResolvedValueOnce([LINE]);

      await expect(repository.setReorderLevel('wh-1', 'var-1', 12, audit)).resolves.toEqual(LINE);
      expect(tx.inventory.update).toHaveBeenCalledWith({
        where: { id: 'i-1' },
        data: { reorderLevel: 12 },
      });
      expect(audit).toHaveBeenCalledWith(null, { warehouseId: 'wh-1', variantId: 'var-1' });
      expect(auditLog.appendWithin).toHaveBeenCalledWith(tx, AUDIT_ROW);
    });

    it('writes nothing when the level is already that', async () => {
      tx.$queryRaw
        .mockResolvedValueOnce([{ id: 'i-1', reorderLevel: 0 }])
        .mockResolvedValueOnce([LINE]);

      await expect(repository.setReorderLevel('wh-1', 'var-1', 0, audit)).resolves.toEqual(LINE);
      expect(tx.inventory.update).not.toHaveBeenCalled();
      expect(auditLog.appendWithin).not.toHaveBeenCalled();
    });

    it('answers undefined where the hub never stocked it', async () => {
      tx.$queryRaw.mockResolvedValue([]);

      await expect(repository.setReorderLevel('wh-1', 'var-9', 3, audit)).resolves.toBeUndefined();
      expect(auditLog.appendWithin).not.toHaveBeenCalled();
    });
  });

  describe('setBatchCost', () => {
    const batch = { id: 'b-1', variantId: 'var-1', warehouseId: 'wh-1', unitCostPoysha: 45_000n };

    it('saves the cost and its audit row, built from the old cost', async () => {
      tx.$queryRaw.mockResolvedValue([batch]);

      await expect(repository.setBatchCost('b-1', 50_000n, audit)).resolves.toEqual({
        ...batch,
        unitCostPoysha: 50_000n,
      });
      expect(tx.inventoryBatch.update).toHaveBeenCalledWith({
        where: { id: 'b-1' },
        data: { unitCostPoysha: 50_000n },
      });
      expect(audit).toHaveBeenCalledWith(45_000n, batch);
      expect(auditLog.appendWithin).toHaveBeenCalledWith(tx, AUDIT_ROW);
    });

    it('writes nothing when the cost is already that', async () => {
      tx.$queryRaw.mockResolvedValue([batch]);

      await expect(repository.setBatchCost('b-1', 45_000n, audit)).resolves.toEqual(batch);
      expect(tx.inventoryBatch.update).not.toHaveBeenCalled();
      expect(auditLog.appendWithin).not.toHaveBeenCalled();
    });

    it('answers undefined for an unknown batch', async () => {
      tx.$queryRaw.mockResolvedValue([]);

      await expect(repository.setBatchCost('b-9', null, audit)).resolves.toBeUndefined();
    });
  });

  it.each<[string, () => Promise<unknown>]>([
    ['writeOffBatch', () => repository.writeOffBatch(writeOff)],
    ['setReorderLevel', () => repository.setReorderLevel('wh-1', 'var-1', 3, audit)],
    ['setBatchCost', () => repository.setBatchCost('b-1', null, audit)],
  ])('%s answers null and logs when the database fails', async (_name, write) => {
    prisma.$transaction.mockRejectedValue(new Error('connection lost'));

    await expect(write()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
