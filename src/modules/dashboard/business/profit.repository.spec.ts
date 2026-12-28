import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { ProfitRepository } from './profit.repository';

const FROM = new Date('2026-12-21T18:00:00.000Z');
const TO = new Date('2026-12-28T02:30:00.000Z');

// What the query selects is proved against Postgres in test/dashboard-profit.e2e-spec.ts.
describe('ProfitRepository', () => {
  let prisma: { $queryRaw: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let repository: ProfitRepository;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn() };
    logger = createMockLogger();
    repository = new ProfitRepository(prisma as unknown as PrismaService, logger);
  });

  it('hands the one row over', async () => {
    const row = { revenuePoysha: 30_000n, costPoysha: 18_000n, units: 2, costedUnits: 2 };
    prisma.$queryRaw.mockResolvedValue([row]);

    await expect(repository.summarise(FROM, TO)).resolves.toBe(row);
  });

  it('answers null and logs when the read fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection reset'));

    await expect(repository.summarise(FROM, TO)).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
