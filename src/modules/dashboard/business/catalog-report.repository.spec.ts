import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { resolvePeriod } from '../period';
import { CatalogReportRepository } from './catalog-report.repository';

const NOW = new Date('2026-12-28T02:30:00.000Z');
const PERIOD = resolvePeriod('7d', NOW);
const FROM = PERIOD.from;

// What the queries select is proved against Postgres in test/dashboard-business.e2e-spec.ts.
describe('CatalogReportRepository', () => {
  let prisma: { $queryRaw: jest.Mock; review: { aggregate: jest.Mock; findMany: jest.Mock } };
  let logger: jest.Mocked<PinoLogger>;
  let repository: CatalogReportRepository;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn(), review: { aggregate: jest.fn(), findMany: jest.fn() } };
    logger = createMockLogger();
    repository = new CatalogReportRepository(prisma as unknown as PrismaService, logger);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['findTopProducts', () => repository.findTopProducts(PERIOD, 10)],
    ['findTopCategories', () => repository.findTopCategories(FROM, NOW, 8)],
  ])('%s hands its rows over', async (_name, read) => {
    const rows = [{ name: 'Honey' }];
    prisma.$queryRaw.mockResolvedValue(rows);

    await expect(read()).resolves.toBe(rows);
  });

  it('counts every product that is not selling, not only those listed', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { productId: 'p1', name: 'Honey', available: 9, total: 14 },
    ]);

    await expect(repository.findNotSelling(FROM, NOW, 1)).resolves.toEqual({
      total: 14,
      items: [{ productId: 'p1', name: 'Honey', available: 9 }],
    });
  });

  it('rates by published reviews written in the period', async () => {
    prisma.review.aggregate.mockResolvedValue({ _avg: { rating: 4.25 }, _count: 8 });

    await expect(repository.summariseRatings(FROM, NOW)).resolves.toEqual({
      average: 4.25,
      count: 8,
    });
    expect(prisma.review.aggregate.mock.calls[0][0].where).toEqual({
      status: 'PUBLISHED',
      createdAt: { gte: FROM, lt: NOW },
    });
  });

  it('lists the newest published reviews at or under the limit, with their product', async () => {
    prisma.review.findMany.mockResolvedValue([
      { id: 'r1', rating: 2, title: null, product: { nameEn: 'Honey' } },
    ]);

    await expect(repository.findLowRatings(FROM, NOW, 2, 5)).resolves.toEqual([
      { reviewId: 'r1', productName: 'Honey', rating: 2, title: null },
    ]);
    const [{ where, take, orderBy }] = prisma.review.findMany.mock.calls[0];
    expect(where).toEqual({
      status: 'PUBLISHED',
      createdAt: { gte: FROM, lt: NOW },
      rating: { lte: 2 },
    });
    expect(take).toBe(5);
    expect(orderBy[0]).toEqual({ createdAt: 'desc' });
  });

  it.each<[string, () => Promise<unknown>]>([
    ['findTopProducts', () => repository.findTopProducts(PERIOD, 10)],
    ['findTopCategories', () => repository.findTopCategories(FROM, NOW, 8)],
    ['findNotSelling', () => repository.findNotSelling(FROM, NOW, 10)],
    ['summariseRatings', () => repository.summariseRatings(FROM, NOW)],
    ['findLowRatings', () => repository.findLowRatings(FROM, NOW, 2, 5)],
  ])('%s answers null and logs when the read fails', async (_name, read) => {
    const failure = new Error('connection reset');
    prisma.$queryRaw.mockRejectedValue(failure);
    prisma.review.aggregate.mockRejectedValue(failure);
    prisma.review.findMany.mockRejectedValue(failure);

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
