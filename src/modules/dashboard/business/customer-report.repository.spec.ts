import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { resolvePeriod } from '../period';
import { CustomerReportRepository } from './customer-report.repository';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');
const PERIOD = resolvePeriod('7d', NOW);

// What the queries select is proved against Postgres in test/dashboard-business.e2e-spec.ts.
describe('CustomerReportRepository', () => {
  let prisma: { $queryRaw: jest.Mock; user: { count: jest.Mock; findMany: jest.Mock } };
  let logger: jest.Mocked<PinoLogger>;
  let repository: CustomerReportRepository;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn(), user: { count: jest.fn(), findMany: jest.fn() } };
    logger = createMockLogger();
    repository = new CustomerReportRepository(prisma as unknown as PrismaService, logger);
  });

  it('counts customers, not staff, who joined in each stretch', async () => {
    prisma.user.count.mockResolvedValueOnce(4).mockResolvedValueOnce(3);

    await expect(repository.countNew(PERIOD)).resolves.toEqual({ current: 4, previous: 3 });
    expect(prisma.user.count.mock.calls).toEqual([
      [
        {
          where: {
            role: 'CUSTOMER',
            createdAt: { gte: new Date('2026-12-21T18:00:00.000Z'), lt: NOW },
          },
        },
      ],
      [
        {
          where: {
            role: 'CUSTOMER',
            createdAt: {
              gte: new Date('2026-12-14T18:00:00.000Z'),
              lt: new Date('2026-12-21T02:30:00.000Z'),
            },
          },
        },
      ],
    ]);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['countOrdering', () => repository.countOrdering(PERIOD.from, NOW)],
    ['findAbandonedCarts', () => repository.findAbandonedCarts(PERIOD.from, NOW)],
  ])('%s hands its one row over', async (_name, read) => {
    const row = { count: 1 };
    prisma.$queryRaw.mockResolvedValue([row]);

    await expect(read()).resolves.toBe(row);
  });

  it('reads the newest customers without their email or phone', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await expect(repository.findNewest(5)).resolves.toEqual([]);
    const [{ where, take, select }] = prisma.user.findMany.mock.calls[0];
    expect(where).toEqual({ role: 'CUSTOMER' });
    expect(take).toBe(5);
    expect(Object.keys(select)).toEqual([
      'id',
      'fullName',
      'createdAt',
      'emailVerifiedAt',
      'phoneVerifiedAt',
    ]);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['countNew', () => repository.countNew(PERIOD)],
    ['countOrdering', () => repository.countOrdering(PERIOD.from, NOW)],
    ['findAbandonedCarts', () => repository.findAbandonedCarts(PERIOD.from, NOW)],
    ['findNewest', () => repository.findNewest(5)],
  ])('%s answers null and logs when the read fails', async (_name, read) => {
    const failure = new Error('connection reset');
    prisma.$queryRaw.mockRejectedValue(failure);
    prisma.user.count.mockRejectedValue(failure);
    prisma.user.findMany.mockRejectedValue(failure);

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
