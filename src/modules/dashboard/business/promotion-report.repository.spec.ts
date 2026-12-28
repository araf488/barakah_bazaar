import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { PromotionReportRepository } from './promotion-report.repository';

const NOW = new Date('2026-12-28T02:30:00.000Z');
const NEXT_WEEK = new Date('2027-01-04T02:30:00.000Z');

// What the queries select is proved against Postgres in test/dashboard-business.e2e-spec.ts.
describe('PromotionReportRepository', () => {
  let prisma: { $queryRaw: jest.Mock; promotion: { count: jest.Mock } };
  let logger: jest.Mocked<PinoLogger>;
  let repository: PromotionReportRepository;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn(), promotion: { count: jest.fn() } };
    logger = createMockLogger();
    repository = new PromotionReportRepository(prisma as unknown as PrismaService, logger);
  });

  it('counts the codes in use, and those of them about to stop', async () => {
    prisma.promotion.count.mockResolvedValueOnce(5).mockResolvedValueOnce(2);

    await expect(repository.countRunning(NOW, NEXT_WEEK)).resolves.toEqual({
      running: 5,
      endingSoon: 2,
    });
  });

  it('hands the most used codes over', async () => {
    const rows = [{ code: 'EID25' }];
    prisma.$queryRaw.mockResolvedValue(rows);

    await expect(repository.findTop(NOW, NEXT_WEEK, 5)).resolves.toBe(rows);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['countRunning', () => repository.countRunning(NOW, NEXT_WEEK)],
    ['findTop', () => repository.findTop(NOW, NEXT_WEEK, 5)],
  ])('%s answers null and logs when the read fails', async (_name, read) => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection reset'));
    prisma.promotion.count.mockRejectedValue(new Error('connection reset'));

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
