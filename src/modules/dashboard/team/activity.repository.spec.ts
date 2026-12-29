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
  let prisma: { $queryRaw: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let repository: ActivityRepository;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn() };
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
});
