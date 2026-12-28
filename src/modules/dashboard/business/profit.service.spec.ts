import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { ProfitRepository } from './profit.repository';
import { ProfitService } from './profit.service';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');

describe('ProfitService', () => {
  let profit: { summarise: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: ProfitService;

  const row = (overrides = {}): object => ({
    revenuePoysha: 90_000n,
    costPoysha: 60_000n,
    units: 8,
    costedUnits: 5,
    ...overrides,
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    profit = { summarise: jest.fn().mockResolvedValue(row()) };
    logger = createMockLogger();
    service = new ProfitService(profit as unknown as ProfitRepository, logger);
  });
  afterEach(() => jest.useRealTimers());

  it('takes the cost off the revenue, and says how much of the cost is known', async () => {
    await expect(service.getProfit('7d')).resolves.toEqual({
      ok: true,
      data: {
        period: expect.objectContaining({ range: '7d' }),
        revenuePoysha: 90_000,
        costPoysha: 60_000,
        profitPoysha: 30_000,
        coveragePercent: 62.5,
      },
    });
    expect(profit.summarise).toHaveBeenCalledWith(new Date('2026-12-21T18:00:00.000Z'), NOW);
  });

  it('reports a loss as one', async () => {
    profit.summarise.mockResolvedValue(row({ revenuePoysha: 50_000n }));

    await expect(service.getProfit('7d')).resolves.toMatchObject({
      data: { profitPoysha: -10_000 },
    });
  });

  it.each([
    ['null when nothing was delivered', 0, 0, null],
    ['0 when no cost is known', 0, 8, 0],
    ['100 when every cost is known', 8, 8, 100],
    ['not 0 when one in many is known', 1, 5_000, 0.1],
    ['not 100 when one in many is missing', 4_999, 5_000, 99.9],
  ])('gives a coverage of %s', async (_case, costedUnits, units, coveragePercent) => {
    profit.summarise.mockResolvedValue(row({ costedUnits, units }));

    await expect(service.getProfit('30d')).resolves.toMatchObject({ data: { coveragePercent } });
  });

  it('answers 503 when the figures could not be read', async () => {
    profit.summarise.mockResolvedValue(null);

    await expect(service.getProfit('7d')).resolves.toEqual({
      ok: false,
      status: 503,
      message: 'Could not load this part of the dashboard. Please try again.',
    });
  });

  it('turns an unexpected fault into a logged 500', async () => {
    profit.summarise.mockRejectedValue(new Error('boom'));

    await expect(service.getProfit('7d')).resolves.toEqual({
      ok: false,
      status: 500,
      message: 'Something went wrong on our end. Please try again.',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
