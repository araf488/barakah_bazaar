import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { StockQueryDto } from './dto/inventory.dto';
import { StockBatchQueryDto, StockHistoryQueryDto } from './dto/stock-read.dto';
import { StockReadRepository } from './stock-read.repository';

const LINE = { variantId: 'var-1', quantityOnHand: 15 };
const query = <T extends object>(type: new () => T, values: Partial<T> = {}): T =>
  Object.assign(new type(), values);

// What the queries select is proved against Postgres in test/inventory-stock.e2e-spec.ts.
describe('StockReadRepository', () => {
  let prisma: {
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
    product: { findUnique: jest.Mock };
    inventoryBatch: { findMany: jest.Mock; count: jest.Mock };
    stockMovement: { findMany: jest.Mock; count: jest.Mock };
    user: { findMany: jest.Mock };
  };
  let logger: jest.Mocked<PinoLogger>;
  let repository: StockReadRepository;

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([LINE]),
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
      product: { findUnique: jest.fn().mockResolvedValue({ id: 'p-1' }) },
      inventoryBatch: {
        findMany: jest.fn().mockResolvedValue([{ id: 'b-1' }]),
        count: jest.fn().mockResolvedValue(31),
      },
      stockMovement: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      user: { findMany: jest.fn().mockResolvedValue([]) },
    };
    logger = createMockLogger();
    repository = new StockReadRepository(prisma as unknown as PrismaService, logger);
  });

  it('counts every match, not only the page it read', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([LINE]).mockResolvedValueOnce([{ total: 240 }]);

    await expect(repository.findPage(query(StockQueryDto))).resolves.toEqual({
      items: [LINE],
      total: 240,
    });
  });

  it('reads a product with its lines', async () => {
    await expect(repository.findProduct('p-1')).resolves.toEqual({
      product: { id: 'p-1' },
      lines: [LINE],
    });
  });

  it('answers undefined for an unknown product, reading no lines', async () => {
    prisma.product.findUnique.mockResolvedValue(null);

    await expect(repository.findProduct('p-9')).resolves.toBeUndefined();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('reads batches with units left, first to expire first', async () => {
    const page = await repository.findBatches('p-1', query(StockBatchQueryDto));

    expect(page).toEqual({ items: [{ id: 'b-1' }], total: 31 });
    expect(prisma.inventoryBatch.findMany.mock.calls[0][0]).toMatchObject({
      where: { variant: { productId: 'p-1' }, quantity: { gt: 0 } },
      orderBy: [
        { expiresAt: { sort: 'asc', nulls: 'last' } },
        { receivedAt: 'asc' },
        { id: 'asc' },
      ],
    });
  });

  it('reads used-up batches of one pack at one hub, latest delivery first', async () => {
    await repository.findBatches(
      'p-1',
      query(StockBatchQueryDto, { state: 'empty', warehouseId: 'wh-1', variantId: 'var-1' }),
    );

    expect(prisma.inventoryBatch.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        variant: { productId: 'p-1' },
        warehouseId: 'wh-1',
        variantId: 'var-1',
        quantity: 0,
      },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
    });
  });

  it('names who made each change, and nobody for a sale or a nameless account', async () => {
    prisma.stockMovement.findMany.mockResolvedValue([
      { id: 'm-1', actorId: 'u-1' },
      { id: 'm-2', actorId: null },
      { id: 'm-3', actorId: 'u-2' },
      { id: 'm-4', actorId: 'u-1' },
    ]);
    prisma.stockMovement.count.mockResolvedValue(4);
    prisma.user.findMany.mockResolvedValue([
      { id: 'u-1', fullName: 'Karim Ali' },
      { id: 'u-2', fullName: null },
    ]);

    const page = await repository.findMovements('p-1', query(StockHistoryQueryDto));

    expect(page?.items.map(({ actorName }) => actorName)).toEqual([
      'Karim Ali',
      null,
      null,
      'Karim Ali',
    ]);
    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['u-1', 'u-2'] } });
  });

  it('leaves out rows that moved nothing, and asks for no names when there are none', async () => {
    await repository.findMovements('p-1', query(StockHistoryQueryDto));

    expect(prisma.stockMovement.findMany.mock.calls[0][0].where).toEqual({
      variant: { productId: 'p-1' },
      delta: { not: 0 },
    });
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it.each<[string, () => Promise<unknown>]>([
    ['findPage', () => repository.findPage(query(StockQueryDto))],
    ['findProduct', () => repository.findProduct('p-1')],
    ['findBatches', () => repository.findBatches('p-1', query(StockBatchQueryDto))],
    ['findMovements', () => repository.findMovements('p-1', query(StockHistoryQueryDto))],
    ['searchVariants', () => repository.searchVariants('almond', 20)],
  ])('%s answers null and logs when the read fails', async (_name, read) => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection reset'));
    prisma.$transaction.mockRejectedValue(new Error('connection reset'));

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
