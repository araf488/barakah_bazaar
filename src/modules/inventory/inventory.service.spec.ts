import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { StockMovementReason, UserRole, StorageType } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { AdminCatalogRepository } from '../admin/admin-catalog.repository';
import { AuthService } from '../auth/auth.service';
import { AdjustStockDto, ReceiveStockDto } from './dto/inventory.dto';
import { InventoryRepository } from './inventory.repository';
import { InventoryService } from './inventory.service';

const staff: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.WAREHOUSE,
};

const WAREHOUSE = 'wh-1';
const VARIANT = 'var-1';
const TOMORROW = new Date(Date.now() + 86_400_000).toISOString();

const LINE = { variantId: VARIANT, quantityOnHand: 17 };

const receiveDto = (overrides: Partial<ReceiveStockDto> = {}): ReceiveStockDto =>
  Object.assign(new ReceiveStockDto(), {
    warehouseId: WAREHOUSE,
    variantId: VARIANT,
    quantity: 100,
    ...overrides,
  });

const adjustDto = (overrides: Partial<AdjustStockDto> = {}): AdjustStockDto =>
  Object.assign(new AdjustStockDto(), {
    warehouseId: WAREHOUSE,
    variantId: VARIANT,
    delta: -3,
    reason: StockMovementReason.DAMAGE,
    note: 'Crushed in transit',
    ...overrides,
  });

describe('InventoryService', () => {
  let repository: Record<string, jest.Mock>;
  let catalog: Record<string, jest.Mock>;
  let authService: { resolveActiveUserId: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: InventoryService;

  beforeEach(() => {
    repository = {
      receive: jest.fn().mockResolvedValue({
        kind: 'received',
        batch: { id: 'batch-1', createdAt: new Date() },
      }),
      adjust: jest.fn().mockResolvedValue({ kind: 'adjusted', line: LINE }),
      findWarehouseById: jest.fn().mockResolvedValue({
        id: 'wh-1',
        isActive: true,
        storageTypes: [StorageType.AMBIENT, StorageType.CHILLED, StorageType.FROZEN],
      }),
    };
    catalog = {
      findVariantById: jest
        .fn()
        .mockResolvedValue({ id: VARIANT, productId: 'p-1', isActive: true }),
      findProductById: jest.fn().mockResolvedValue({
        id: 'p-1',
        isPerishable: false,
        shelfLifeHours: null,
        storageType: StorageType.AMBIENT,
      }),
    };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    service = new InventoryService(
      repository as unknown as InventoryRepository,
      catalog as unknown as AdminCatalogRepository,
      authService as unknown as AuthService,
      logger,
    );
  });

  describe('receiveStock', () => {
    it('books a delivery', async () => {
      const result = await service.receiveStock(staff, receiveDto());

      expect(result.ok).toBe(true);
      expect(repository.receive.mock.calls[0][0].quantity).toBe(100);
      expect(repository.receive.mock.calls[0][0].actorId).toBe('user-1');
    });

    it('requires an expiry for a perishable product', async () => {
      // A perishable batch with no expiry cannot be picked first-expiry-first-out, which is
      // the one thing this module exists to do.
      catalog.findProductById.mockResolvedValue({
        id: 'p-1',
        isPerishable: true,
        shelfLifeHours: null,
        storageType: StorageType.AMBIENT,
      });

      const result = await service.receiveStock(staff, receiveDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.BAD_REQUEST,
        message: 'This product is perishable, so a receipt must include the batch expiry date.',
      });
      expect(repository.receive).not.toHaveBeenCalled();
    });

    it('accepts a perishable receipt that carries an expiry', async () => {
      catalog.findProductById.mockResolvedValue({
        id: 'p-1',
        isPerishable: true,
        shelfLifeHours: null,
        storageType: StorageType.AMBIENT,
      });

      const result = await service.receiveStock(staff, receiveDto({ expiresAt: TOMORROW }));

      expect(result.ok).toBe(true);
    });

    it('refuses stock that has already expired', async () => {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString();

      const result = await service.receiveStock(staff, receiveDto({ expiresAt: yesterday }));

      expect(!result.ok && result.message).toBe(
        'The expiry date has already passed. Receive it as a write-off instead.',
      );
    });

    it('refuses an inactive variant', async () => {
      catalog.findVariantById.mockResolvedValue({ id: VARIANT, productId: 'p-1', isActive: false });

      const result = await service.receiveStock(staff, receiveDto());

      expect(!result.ok && result.message).toBe(
        'That product variant does not exist or is inactive.',
      );
    });

    it('refuses a receipt into a hub that is out of service, before writing', async () => {
      repository.findWarehouseById.mockResolvedValue({
        id: 'wh-1',
        isActive: false,
        storageTypes: [StorageType.AMBIENT],
      });

      const result = await service.receiveStock(staff, receiveDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This warehouse is out of service. Reactivate it before receiving stock into it.',
      });
      expect(repository.receive).not.toHaveBeenCalled();
    });

    it('answers 409 when the hub went out of service before the locked write', async () => {
      repository.receive.mockResolvedValue({ kind: 'warehouse-inactive' });

      const result = await service.receiveStock(staff, receiveDto());

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This warehouse is out of service. Reactivate it before receiving stock into it.',
      });
    });

    it('answers 503 when the receipt transaction faults', async () => {
      repository.receive.mockResolvedValue(null);

      const result = await service.receiveStock(staff, receiveDto());

      expect(!result.ok && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });

    it('reports the booked batch id', async () => {
      const result = await service.receiveStock(staff, receiveDto());

      expect(result.ok && result.data.id).toBe('batch-1');
    });

    it('converts unit cost to BigInt poysha', async () => {
      await service.receiveStock(staff, receiveDto({ unitCostPoysha: 90000 }));

      expect(repository.receive.mock.calls[0][0].unitCostPoysha).toBe(90000n);
    });
  });

  describe('adjustStock', () => {
    it('answers with the line as the change left it, without a second read', async () => {
      const result = await service.adjustStock(staff, adjustDto());

      expect(result).toEqual({ ok: true, data: { variantId: 'var-1', quantityOnHand: 17 } });
      expect(repository.adjust).toHaveBeenCalledWith({
        warehouseId: 'wh-1',
        variantId: 'var-1',
        delta: -3,
        reason: 'DAMAGE',
        note: 'Crushed in transit',
        actorId: 'user-1',
      });
    });

    it.each([
      [
        'more than is on hand',
        -50,
        { kind: 'not-enough', onHand: 20, reserved: 5 },
        409,
        'Only 20 units are on hand. An adjustment cannot take stock below zero.',
      ],
      [
        'units reserved by orders',
        -18,
        { kind: 'not-enough', onHand: 20, reserved: 5 },
        409,
        '5 of the 20 units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
      ],
      [
        'from a hub that never had any',
        -1,
        { kind: 'no-line' },
        404,
        'No stock has ever been received for this variant at this warehouse.',
      ],
    ])('says why it did not remove %s', async (_label, delta, refusal, status, message) => {
      repository.adjust.mockResolvedValue({ kind: 'refused', refusal });

      const result = await service.adjustStock(staff, adjustDto({ delta }));

      expect(result).toEqual({ ok: false, status, message });
    });

    it('answers 409 when the hub is out of service', async () => {
      repository.adjust.mockResolvedValue({ kind: 'warehouse-inactive' });

      const result = await service.adjustStock(staff, adjustDto({ delta: 5 }));

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This warehouse is out of service. Reactivate it before adding stock to it.',
      });
    });

    it('answers 503 when the adjustment write faults', async () => {
      repository.adjust.mockResolvedValue(null);

      const result = await service.adjustStock(staff, adjustDto());

      expect(!result.ok && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });

    it('answers 500 and logs when something throws', async () => {
      repository.adjust.mockRejectedValue(new Error('boom'));

      const result = await service.adjustStock(staff, adjustDto());

      expect(!result.ok && result.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(logger.error).toHaveBeenCalledTimes(1);
    });

    it('passes a disabled staff account through without writing', async () => {
      authService.resolveActiveUserId.mockResolvedValue({
        ok: false,
        status: HttpStatus.FORBIDDEN,
        message: 'This account has been disabled. Please contact support.',
      });

      const result = await service.adjustStock(staff, adjustDto());

      expect(!result.ok && result.status).toBe(HttpStatus.FORBIDDEN);
      expect(repository.adjust).not.toHaveBeenCalled();
    });
  });

  describe('receipt: cold-chain guards', () => {
    const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

    const product = (overrides = {}) => ({
      id: 'p-1',
      isPerishable: true,
      shelfLifeHours: 72,
      storageType: StorageType.CHILLED,
      ...overrides,
    });

    it('refuses an expiry further out than the product can possibly keep', async () => {
      // Not a computed expiry — a ceiling. A date beyond it is a typo, most often a mistyped
      // year, and accepting it would let FEFO hand out spoiled stock last.
      catalog.findProductById.mockResolvedValue(product());

      const result = await service.receiveStock(staff, receiveDto({ expiresAt: inHours(24 * 30) }));

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.BAD_REQUEST,
        message:
          'That expiry is more than 72 hours away, which is longer than this product keeps. Check the date on the batch.',
      });
      expect(repository.receive).not.toHaveBeenCalled();
    });

    describe('when the shelf life runs out part-way through a day', () => {
      // 10:00 on 29 Dec in Dhaka, so 72 hours ends at 10:00 on 1 Jan.
      beforeEach(() => {
        jest.useFakeTimers({ now: new Date('2026-12-29T04:00:00.000Z') });
        catalog.findProductById.mockResolvedValue(product());
      });
      afterEach(() => jest.useRealTimers());

      it('accepts that day, because a printed date means the end of it', async () => {
        const result = await service.receiveStock(
          staff,
          receiveDto({ expiresAt: '2027-01-01T23:59:59.999+06:00' }),
        );

        expect(result.ok).toBe(true);
      });

      it('refuses the day after', async () => {
        const result = await service.receiveStock(
          staff,
          receiveDto({ expiresAt: '2027-01-02T00:00:00.000+06:00' }),
        );

        expect(!result.ok && result.message).toBe(
          'That expiry is more than 72 hours away, which is longer than this product keeps. Check the date on the batch.',
        );
        expect(repository.receive).not.toHaveBeenCalled();
      });
    });

    it('accepts an expiry inside the shelf life', async () => {
      catalog.findProductById.mockResolvedValue(product());

      const result = await service.receiveStock(staff, receiveDto({ expiresAt: inHours(48) }));

      expect(result.ok).toBe(true);
    });

    it('accepts an expiry sooner than the shelf life, since stock arrives part-used', async () => {
      catalog.findProductById.mockResolvedValue(product());

      const result = await service.receiveStock(staff, receiveDto({ expiresAt: inHours(6) }));

      expect(result.ok).toBe(true);
    });

    it('never computes an expiry from shelf life, only bounds one', async () => {
      catalog.findProductById.mockResolvedValue(product({ isPerishable: false }));

      await service.receiveStock(staff, receiveDto());

      expect(repository.receive.mock.calls[0][0].expiresAt).toBeNull();
    });

    it('skips the check for a product with no declared shelf life', async () => {
      catalog.findProductById.mockResolvedValue(product({ shelfLifeHours: null }));

      const result = await service.receiveStock(
        staff,
        receiveDto({ expiresAt: inHours(24 * 365) }),
      );

      expect(result.ok).toBe(true);
    });

    it('refuses stock a hub cannot hold', async () => {
      // Enforced at receipt, not only at checkout: by checkout the frozen goods are already
      // sitting in a dry room.
      catalog.findProductById.mockResolvedValue(product({ storageType: StorageType.FROZEN }));
      repository.findWarehouseById.mockResolvedValue({
        id: 'wh-1',
        isActive: true,
        storageTypes: [StorageType.AMBIENT],
      });

      const result = await service.receiveStock(staff, receiveDto({ expiresAt: inHours(24) }));

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This hub cannot store FROZEN items. Receive them into a hub that can.',
      });
      expect(repository.receive).not.toHaveBeenCalled();
    });

    it('accepts stock into a hub that declares the condition', async () => {
      catalog.findProductById.mockResolvedValue(product({ storageType: StorageType.FROZEN }));
      repository.findWarehouseById.mockResolvedValue({
        id: 'wh-1',
        isActive: true,
        storageTypes: [StorageType.AMBIENT, StorageType.FROZEN],
      });

      const result = await service.receiveStock(staff, receiveDto({ expiresAt: inHours(24) }));

      expect(result.ok).toBe(true);
    });

    it('reports 404 for a hub that does not exist', async () => {
      catalog.findProductById.mockResolvedValue(product({ isPerishable: false }));
      repository.findWarehouseById.mockResolvedValue(undefined);

      const result = await service.receiveStock(staff, receiveDto());

      expect(result.ok === false && result.status).toBe(HttpStatus.NOT_FOUND);
    });

    it('reports 503 rather than refusing when the hub cannot be read', async () => {
      catalog.findProductById.mockResolvedValue(product({ isPerishable: false }));
      repository.findWarehouseById.mockResolvedValue(null);

      const result = await service.receiveStock(staff, receiveDto());

      expect(result.ok === false && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });
  });
});
