import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { StockRepository } from './stock.repository';

const NOW = new Date('2026-12-28T02:30:00.000Z');

// What the queries select is proved against Postgres in test/dashboard-today.e2e-spec.ts.
describe('StockRepository', () => {
  let prisma: { $queryRaw: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let repository: StockRepository;

  const reads: [string, () => Promise<unknown>][] = [
    ['findOutOfStock', () => repository.findOutOfStock(NOW, 10)],
    ['findLow', () => repository.findLow(NOW, 5, 10)],
    ['findExpiring', () => repository.findExpiring(NOW, 10)],
  ];

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn() };
    logger = createMockLogger();
    repository = new StockRepository(prisma as unknown as PrismaService, logger);
  });

  it.each(reads)('%s splits the total off its rows', async (_name, read) => {
    prisma.$queryRaw.mockResolvedValue([{ productId: 'p1', total: 14 }]);

    await expect(read()).resolves.toEqual({ total: 14, items: [{ productId: 'p1' }] });
  });

  it.each(reads)('%s answers null and logs when the read fails', async (_name, read) => {
    prisma.$queryRaw.mockRejectedValue(new Error('connection reset'));

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
