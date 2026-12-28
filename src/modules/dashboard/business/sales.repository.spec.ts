import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { SalesRepository } from './sales.repository';

const FROM = new Date('2026-12-27T18:00:00.000Z');
const TO = new Date('2026-12-28T04:42:00.000Z');

// What the queries select is proved against Postgres in test/dashboard-sales.e2e-spec.ts.
describe('SalesRepository', () => {
  let prisma: { $queryRaw: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let repository: SalesRepository;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn() };
    logger = createMockLogger();
    repository = new SalesRepository(prisma as unknown as PrismaService, logger);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['findBuckets', () => repository.findBuckets(FROM, TO, 'hour')],
    ['findPayments', () => repository.findPayments(FROM, TO)],
    ['findHours', () => repository.findHours(FROM, TO)],
    ['findAreas', () => repository.findAreas(FROM, TO, 8)],
  ])('%s hands its rows over', async (_name, read) => {
    const rows = [{ orders: 1 }];
    prisma.$queryRaw.mockResolvedValue(rows);

    await expect(read()).resolves.toBe(rows);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['findBuckets', () => repository.findBuckets(FROM, TO, 'day')],
    ['findPayments', () => repository.findPayments(FROM, TO)],
    ['findHours', () => repository.findHours(FROM, TO)],
    ['findAreas', () => repository.findAreas(FROM, TO, 8)],
  ])('%s answers null and logs when the read fails', async (_name, read) => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection reset'));

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
