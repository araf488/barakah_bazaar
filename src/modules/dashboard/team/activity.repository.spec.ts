import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { ActivityRepository, ActivityRow } from './activity.repository';

const EVERYTHING = { after: null, actorId: null, kind: null };

const pointingAt = (targetType: string, targetId: string | null): ActivityRow => ({
  id: 'row-1',
  source: 'audit',
  at: new Date('2026-12-28T02:30:00.000Z'),
  actorId: 'user-1',
  actorName: 'Rahim Uddin',
  action: 'product.updated',
  targetType,
  targetId,
  quantity: null,
});

// Which rows come back, and in what order, is proved in test/dashboard-team.e2e-spec.ts.
describe('ActivityRepository', () => {
  const tables = [
    'order',
    'product',
    'category',
    'deliveryZone',
    'warehouse',
    'productVariant',
    'promotion',
    'review',
    'user',
    'staffInvitation',
    'deliverySlot',
  ] as const;
  let prisma: { $queryRaw: jest.Mock } & Record<(typeof tables)[number], { findMany: jest.Mock }>;
  let logger: jest.Mocked<PinoLogger>;
  let repository: ActivityRepository;

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn(),
      ...Object.fromEntries(tables.map((table) => [table, { findMany: jest.fn() }])),
    } as typeof prisma;
    logger = createMockLogger();
    repository = new ActivityRepository(prisma as unknown as PrismaService, logger);
  });

  it('hands the page over', async () => {
    const rows = [pointingAt('Product', 'product-1')];
    prisma.$queryRaw.mockResolvedValue(rows);

    await expect(repository.findPage(EVERYTHING, 31)).resolves.toBe(rows);
  });

  it('answers null and logs when the page could not be read', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection reset'));

    await expect(repository.findPage(EVERYTHING, 31)).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  const product = { id: 'product-1', nameEn: 'Miniket Rice' };
  it.each([
    ['Order', 'order', { orderNumber: 'BB-1' }, { label: 'BB-1' }],
    ['Product', 'product', { nameEn: 'Miniket Rice' }, { label: 'Miniket Rice' }],
    ['Category', 'category', { nameEn: 'Rice' }, { label: 'Rice' }],
    ['DeliveryZone', 'deliveryZone', { nameEn: 'Savar' }, { label: 'Savar' }],
    ['Warehouse', 'warehouse', { nameEn: 'Main hub' }, { label: 'Main hub' }],
    [
      'ProductVariant',
      'productVariant',
      { nameEn: '5 kg', product },
      { type: 'Product', id: 'product-1', label: 'Miniket Rice, 5 kg' },
    ],
    ['Promotion', 'promotion', { code: 'EID10' }, { label: 'EID10' }],
    ['Review', 'review', { product }, { label: 'Miniket Rice' }],
    ['User', 'user', { fullName: 'Karim', email: 'k@x.bd' }, { label: 'Karim' }],
    ['User', 'user', { fullName: null, email: 'k@x.bd' }, { label: 'k@x.bd' }],
    ['StaffInvitation', 'staffInvitation', { email: 'new@x.bd' }, { label: 'new@x.bd' }],
    ['DeliverySlot', 'deliverySlot', { labelEn: 'Morning' }, { label: 'Morning' }],
  ] as const)('names a %s', async (type, table, row, expected) => {
    prisma[table].findMany.mockResolvedValue([{ id: 'target-1', ...row }]);

    await expect(repository.findTargets([pointingAt(type, 'target-1')])).resolves.toEqual(
      new Map([['target-1', { type, id: 'target-1', ...expected }]]),
    );
  });

  it('asks once for each kind of target, however many rows point at it', async () => {
    prisma.order.findMany.mockResolvedValue([]);

    await repository.findTargets([
      pointingAt('Order', 'order-1'),
      pointingAt('Order', 'order-1'),
      pointingAt('Order', 'order-2'),
    ]);

    expect(prisma.order.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['order-1', 'order-2'] } } }),
    );
  });

  it('leaves out what has no name, and what points at nothing', async () => {
    await expect(
      repository.findTargets([pointingAt('Session', 'session-1'), pointingAt('Product', null)]),
    ).resolves.toEqual(new Map());
    expect(prisma.product.findMany).not.toHaveBeenCalled();
  });

  it('answers null and logs when the names could not be read', async () => {
    prisma.product.findMany.mockRejectedValue(new Error('connection reset'));

    await expect(repository.findTargets([pointingAt('Product', 'product-1')])).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
