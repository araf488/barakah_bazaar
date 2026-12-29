import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { StockQueryDto } from './dto/inventory.dto';
import { StockBatchQueryDto, StockHistoryQueryDto } from './dto/stock-read.dto';
import { StockReadRepository } from './stock-read.repository';
import { StockReadService } from './stock-read.service';

const HOUR_MS = 3_600_000;
const as = (role: UserRole): AuthenticatedUser => ({
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'test@example.com',
  role,
});

const batchRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'b-1',
  variantId: 'var-1',
  warehouseId: 'wh-1',
  variant: { sku: 'ALM-500', nameEn: '500g' },
  warehouse: { code: 'DHK-GUL' },
  batchCode: 'LOT-7',
  quantity: 12,
  receivedAt: new Date('2026-12-01T00:00:00.000Z'),
  expiresAt: null,
  unitCostPoysha: 45_000n,
  ...overrides,
});

const productRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'p-1',
  nameEn: 'Premium Almonds',
  storageType: 'AMBIENT',
  isPerishable: false,
  shelfLifeHours: null,
  isActive: true,
  publishedAt: new Date('2026-01-01T00:00:00.000Z'),
  variants: [{ id: 'var-1', sku: 'ALM-500', nameEn: '500g', isActive: true }],
  ...overrides,
});

describe('StockReadService', () => {
  let repository: Record<
    'findPage' | 'findProduct' | 'findBatches' | 'findMovements' | 'searchVariants',
    jest.Mock
  >;
  let logger: jest.Mocked<PinoLogger>;
  let service: StockReadService;

  const calls: [keyof typeof repository, () => Promise<unknown>][] = [
    ['findPage', () => service.listStock(new StockQueryDto())],
    ['findProduct', () => service.getProduct('p-1')],
    [
      'findBatches',
      () => service.listBatches(as(UserRole.WAREHOUSE), 'p-1', new StockBatchQueryDto()),
    ],
    ['findMovements', () => service.listMovements('p-1', new StockHistoryQueryDto())],
    ['searchVariants', () => service.searchVariants('almond')],
  ];

  beforeEach(() => {
    repository = {
      findPage: jest.fn(),
      findProduct: jest.fn(),
      findBatches: jest.fn().mockResolvedValue({ items: [batchRow()], total: 1 }),
      findMovements: jest.fn(),
      searchVariants: jest.fn().mockResolvedValue([]),
    };
    logger = createMockLogger();
    service = new StockReadService(repository as unknown as StockReadRepository, logger);
  });

  it('pages stock lines with the total the database counted', async () => {
    repository.findPage.mockResolvedValue({ items: [{ variantId: 'var-1' }], total: 240 });

    const result = await service.listStock(
      Object.assign(new StockQueryDto(), { page: 2, limit: 100 }),
    );

    expect(result).toMatchObject({
      ok: true,
      data: { items: [{ variantId: 'var-1' }], meta: { totalItems: 240, page: 2, limit: 100 } },
    });
  });

  describe('getProduct', () => {
    it.each([
      ['a published product', {}, true],
      ['a draft', { publishedAt: null }, false],
      ['one due to be published', { publishedAt: new Date(Date.now() + HOUR_MS) }, false],
      ['one switched off', { isActive: false }, false],
    ])('knows whether %s is on sale', async (_label, overrides, isOnSale) => {
      repository.findProduct.mockResolvedValue({ product: productRow(overrides), lines: [] });

      await expect(service.getProduct('p-1')).resolves.toMatchObject({
        ok: true,
        data: { productId: 'p-1', isOnSale },
      });
    });

    it('lists every pack, stocked or not', async () => {
      repository.findProduct.mockResolvedValue({ product: productRow(), lines: [] });

      await expect(service.getProduct('p-1')).resolves.toMatchObject({
        data: {
          variants: [{ variantId: 'var-1', sku: 'ALM-500', nameEn: '500g', isActive: true }],
          lines: [],
        },
      });
    });

    it('answers 404 for an unknown product', async () => {
      repository.findProduct.mockResolvedValue(undefined);

      await expect(service.getProduct('p-9')).resolves.toEqual({
        ok: false,
        status: 404,
        message: 'Product was not found.',
      });
    });
  });

  describe('listBatches', () => {
    const first = async (role: UserRole) => {
      const result = await service.listBatches(as(role), 'p-1', new StockBatchQueryDto());
      return result.ok ? result.data.items[0] : undefined;
    };

    it('shows the purchase cost to the owner', async () => {
      await expect(first(UserRole.SUPER_ADMIN)).resolves.toHaveProperty('unitCostPoysha', 45000);
    });

    it('tells the owner when a cost was never entered', async () => {
      repository.findBatches.mockResolvedValue({
        items: [batchRow({ unitCostPoysha: null })],
        total: 1,
      });

      await expect(first(UserRole.SUPER_ADMIN)).resolves.toHaveProperty('unitCostPoysha', null);
    });

    it('never mentions a cost to warehouse staff', async () => {
      await expect(first(UserRole.WAREHOUSE)).resolves.toEqual({
        id: 'b-1',
        variantId: 'var-1',
        sku: 'ALM-500',
        variantNameEn: '500g',
        warehouseId: 'wh-1',
        warehouseCode: 'DHK-GUL',
        batchCode: 'LOT-7',
        quantity: 12,
        receivedAt: new Date('2026-12-01T00:00:00.000Z'),
        expiresAt: null,
        isExpired: false,
      });
    });

    it.each([
      [-1, true],
      [1, false],
    ])('marks a batch expiring in %i hours', async (hours, isExpired) => {
      repository.findBatches.mockResolvedValue({
        items: [batchRow({ expiresAt: new Date(Date.now() + hours * HOUR_MS) })],
        total: 1,
      });

      await expect(first(UserRole.WAREHOUSE)).resolves.toHaveProperty('isExpired', isExpired);
    });
  });

  it('shows a movement with its lot number and who made it', async () => {
    const createdAt = new Date();
    const movement = {
      id: 'm-1',
      variantId: 'var-1',
      variant: { sku: 'ALM-500', nameEn: '500g' },
      warehouse: { code: 'DHK-GUL' },
      delta: -3,
      reason: 'DAMAGE',
      note: 'Crushed',
      createdAt,
    };
    repository.findMovements.mockResolvedValue({
      items: [
        { ...movement, batch: { batchCode: 'LOT-7' }, actorName: 'Karim Ali' },
        { ...movement, id: 'm-2', batch: null, actorName: null },
      ],
      total: 2,
    });

    const result = await service.listMovements('p-1', new StockHistoryQueryDto());

    expect(result.ok && result.data.items).toEqual([
      {
        id: 'm-1',
        variantId: 'var-1',
        sku: 'ALM-500',
        variantNameEn: '500g',
        warehouseCode: 'DHK-GUL',
        batchCode: 'LOT-7',
        delta: -3,
        reason: 'DAMAGE',
        note: 'Crushed',
        actorName: 'Karim Ali',
        createdAt,
      },
      expect.objectContaining({ id: 'm-2', batchCode: null, actorName: null }),
    ]);
  });

  it('asks for at most twenty packs, and for any when nothing was typed', async () => {
    await service.searchVariants(undefined);

    expect(repository.searchVariants).toHaveBeenCalledWith('', 20);
  });

  it.each(calls)('answers 503 when %s could not read', async (method, call) => {
    repository[method].mockResolvedValue(null);

    await expect(call()).resolves.toMatchObject({ ok: false, status: 503 });
  });

  it.each(calls)('answers 500 and logs when %s throws', async (method, call) => {
    repository[method].mockRejectedValue(new Error('boom'));

    await expect(call()).resolves.toMatchObject({ ok: false, status: 500 });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
