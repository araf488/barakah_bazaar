import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { TodayRepository } from './today.repository';

const NOW = new Date('2026-12-28T02:30:00.000Z');
const CUTOFFS = {
  unconfirmedBefore: NOW,
  pickingBefore: NOW,
  dispatchedBefore: NOW,
  unpaidBefore: NOW,
  failedAfter: NOW,
};

// What the queries select is proved against Postgres in test/dashboard-today.e2e-spec.ts.
describe('TodayRepository', () => {
  let prisma: { $queryRaw: jest.Mock; review: { aggregate: jest.Mock } };
  let logger: jest.Mocked<PinoLogger>;
  let repository: TodayRepository;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn(), review: { aggregate: jest.fn() } };
    logger = createMockLogger();
    repository = new TodayRepository(prisma as unknown as PrismaService, logger);
  });

  it('splits the total off the queue rows', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { orderId: 'a', total: 31 },
      { orderId: 'b', total: 31 },
    ]);

    await expect(repository.findQueue('2026-12-28', 20)).resolves.toEqual({
      total: 31,
      items: [{ orderId: 'a' }, { orderId: 'b' }],
    });
  });

  it('has a total of zero when the queue is empty', async () => {
    prisma.$queryRaw.mockResolvedValue([]);

    await expect(repository.findQueue('2026-12-28', 20)).resolves.toEqual({ total: 0, items: [] });
  });

  it('compares a status as its own type, or no index on it could be used', async () => {
    prisma.$queryRaw.mockResolvedValue([{}]);

    await repository.countProblems(CUTOFFS);

    const [[query]] = prisma.$queryRaw.mock.calls as [[{ sql: string }]];
    expect(query.sql).toContain('o.status = ');
    expect(query.sql).toContain('n.status IN (');
    expect(query.sql).not.toMatch(/\b[on]\.status::text/);
  });

  it('counts the pending reviews and finds the oldest', async () => {
    prisma.review.aggregate.mockResolvedValue({ _count: { _all: 2 }, _min: { createdAt: NOW } });

    await expect(repository.findWaitingReviews()).resolves.toEqual({
      waiting: 2,
      oldestCreatedAt: NOW,
    });
    expect(prisma.review.aggregate).toHaveBeenCalledWith({
      where: { status: 'PENDING' },
      _count: { _all: true },
      _min: { createdAt: true },
    });
  });

  it.each<[string, () => Promise<unknown>]>([
    ['findSlots', () => repository.findSlots('2026-12-28', 1)],
    ['findQueue', () => repository.findQueue('2026-12-28', 20)],
    ['countProblems', () => repository.countProblems(CUTOFFS)],
    ['findWaitingReviews', () => repository.findWaitingReviews()],
  ])('%s answers null and logs when the read fails', async (_name, read) => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection reset'));
    prisma.review.aggregate.mockRejectedValue(new Error('connection reset'));

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
