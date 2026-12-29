import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import { StockCorrectionRepository } from './stock-correction.repository';
import { StockCorrectionService } from './stock-correction.service';

type LevelCall = Parameters<StockCorrectionRepository['setReorderLevel']>;
type CostCall = Parameters<StockCorrectionRepository['setBatchCost']>;

const LINE = { variantId: 'var-1', quantityOnHand: 6 };
const owner: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'owner@example.com',
  role: UserRole.SUPER_ADMIN,
};

describe('StockCorrectionService', () => {
  let repository: Record<'writeOffBatch' | 'setReorderLevel' | 'setBatchCost', jest.Mock>;
  let authService: { resolveActiveUserId: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: StockCorrectionService;

  const calls: [keyof typeof repository, () => Promise<unknown>][] = [
    ['writeOffBatch', () => service.writeOffBatch(owner, 'b-1', { reason: 'EXPIRY' })],
    ['setReorderLevel', () => service.setReorderLevel(owner, 'wh-1', 'var-1', { reorderLevel: 3 })],
    ['setBatchCost', () => service.setBatchCost(owner, 'b-1', { unitCostPoysha: 50_000 })],
  ];

  beforeEach(() => {
    repository = {
      writeOffBatch: jest.fn().mockResolvedValue({ kind: 'written-off', line: LINE }),
      setReorderLevel: jest.fn().mockResolvedValue(LINE),
      setBatchCost: jest.fn().mockResolvedValue({ id: 'b-1', unitCostPoysha: 50_000n }),
    };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    service = new StockCorrectionService(
      repository as unknown as StockCorrectionRepository,
      authService as unknown as AuthService,
      logger,
    );
  });

  describe('writeOffBatch', () => {
    it('writes off what is left when no quantity is given', async () => {
      await expect(service.writeOffBatch(owner, 'b-1', { reason: 'EXPIRY' })).resolves.toEqual({
        ok: true,
        data: LINE,
      });
      expect(repository.writeOffBatch).toHaveBeenCalledWith({
        batchId: 'b-1',
        reason: 'EXPIRY',
        quantity: null,
        note: null,
        actorId: 'user-1',
      });
    });

    it('passes on how many and why', async () => {
      await service.writeOffBatch(owner, 'b-1', { reason: 'DAMAGE', quantity: 2, note: 'Wet' });

      expect(repository.writeOffBatch).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'DAMAGE', quantity: 2, note: 'Wet' }),
      );
    });

    it.each([
      [
        'the batch is already empty',
        { kind: 'batch-short', left: 0 },
        409,
        'This batch has 0 units left. Reload the page and try again.',
      ],
      [
        'orders have reserved the units',
        { kind: 'refused', refusal: { kind: 'not-enough', onHand: 10, reserved: 3 }, units: 8 },
        409,
        '3 of the 10 units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
      ],
      ['there is no such batch', undefined, 404, 'Batch was not found.'],
    ])('says so when %s', async (_label, result, status, message) => {
      repository.writeOffBatch.mockResolvedValue(result);

      await expect(service.writeOffBatch(owner, 'b-1', { reason: 'EXPIRY' })).resolves.toEqual({
        ok: false,
        status,
        message,
      });
    });
  });

  describe('setReorderLevel', () => {
    it('files the change under the pack, with the hub and both levels', async () => {
      await expect(
        service.setReorderLevel(owner, 'wh-1', 'var-1', { reorderLevel: 0 }),
      ).resolves.toEqual({ ok: true, data: LINE });

      const [warehouseId, variantId, level, audit] = repository.setReorderLevel.mock
        .calls[0] as LevelCall;
      expect([warehouseId, variantId, level]).toEqual(['wh-1', 'var-1', 0]);
      expect(audit(null, { warehouseId, variantId })).toEqual({
        actorId: 'user-1',
        actorEmail: 'owner@example.com',
        actorRole: 'SUPER_ADMIN',
        action: 'stock.low_level_changed',
        entityType: 'ProductVariant',
        entityId: 'var-1',
        before: { warehouseId: 'wh-1', reorderLevel: null },
        after: { warehouseId: 'wh-1', reorderLevel: 0 },
        requestId: null,
      });
    });

    it('answers 404 where the hub never stocked it', async () => {
      repository.setReorderLevel.mockResolvedValue(undefined);

      await expect(
        service.setReorderLevel(owner, 'wh-1', 'var-9', { reorderLevel: 3 }),
      ).resolves.toEqual({
        ok: false,
        status: 404,
        message: 'No stock has ever been received for this variant at this warehouse.',
      });
    });
  });

  describe('setBatchCost', () => {
    const target = { id: 'b-1', variantId: 'var-1', warehouseId: 'wh-1' };

    it('files the change under the pack, with the batch and both costs', async () => {
      await expect(service.setBatchCost(owner, 'b-1', { unitCostPoysha: 50_000 })).resolves.toEqual(
        { ok: true, data: { id: 'b-1', unitCostPoysha: 50000 } },
      );

      const [batchId, cost, audit] = repository.setBatchCost.mock.calls[0] as CostCall;
      expect([batchId, cost]).toEqual(['b-1', 50_000n]);
      expect(audit(45_000n, target)).toMatchObject({
        action: 'stock.cost_changed',
        entityType: 'ProductVariant',
        entityId: 'var-1',
        before: { batchId: 'b-1', warehouseId: 'wh-1', unitCostPoysha: 45000 },
        after: { batchId: 'b-1', warehouseId: 'wh-1', unitCostPoysha: 50000 },
      });
    });

    it('clears a cost that turned out to be unknown', async () => {
      repository.setBatchCost.mockResolvedValue({ id: 'b-1', unitCostPoysha: null });

      await expect(service.setBatchCost(owner, 'b-1', { unitCostPoysha: null })).resolves.toEqual({
        ok: true,
        data: { id: 'b-1', unitCostPoysha: null },
      });
      expect(repository.setBatchCost.mock.calls[0][1]).toBeNull();
    });

    it('answers 404 for an unknown batch', async () => {
      repository.setBatchCost.mockResolvedValue(undefined);

      await expect(service.setBatchCost(owner, 'b-9', { unitCostPoysha: 1 })).resolves.toEqual({
        ok: false,
        status: 404,
        message: 'Batch was not found.',
      });
    });
  });

  it.each(calls)('%s: a disabled account changes nothing', async (method, call) => {
    const refused = { ok: false, status: 403, message: 'This account has been disabled.' };
    authService.resolveActiveUserId.mockResolvedValue(refused);

    await expect(call()).resolves.toEqual(refused);
    expect(repository[method]).not.toHaveBeenCalled();
  });

  it.each(calls)('%s: answers 503 when the database failed', async (method, call) => {
    repository[method].mockResolvedValue(null);

    await expect(call()).resolves.toMatchObject({ ok: false, status: 503 });
  });

  it.each(calls)('%s: answers 500 and logs when something throws', async (method, call) => {
    repository[method].mockRejectedValue(new Error('boom'));

    await expect(call()).resolves.toMatchObject({ ok: false, status: 500 });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
