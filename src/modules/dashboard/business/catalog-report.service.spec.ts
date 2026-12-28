import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { CatalogReportRepository } from './catalog-report.repository';
import { CatalogReportService } from './catalog-report.service';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');
const WEEK_START = new Date('2026-12-21T18:00:00.000Z');

describe('CatalogReportService', () => {
  let catalog: {
    findTopProducts: jest.Mock;
    findTopCategories: jest.Mock;
    findNotSelling: jest.Mock;
    summariseRatings: jest.Mock;
    findLowRatings: jest.Mock;
  };
  let logger: jest.Mocked<PinoLogger>;
  let service: CatalogReportService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    catalog = {
      findTopProducts: jest.fn().mockResolvedValue([
        {
          productId: 'p1',
          name: 'Honey',
          units: 6,
          previousUnits: 4,
          salesPoysha: 90_000n,
          previousSalesPoysha: 0n,
        },
      ]),
      findTopCategories: jest
        .fn()
        .mockResolvedValue([{ categoryId: 'c1', name: 'Pantry', salesPoysha: 90_000n }]),
      findNotSelling: jest
        .fn()
        .mockResolvedValue({ total: 1, items: [{ productId: 'p2', name: 'Ghee', available: 3 }] }),
      summariseRatings: jest.fn().mockResolvedValue({ average: 4.26, count: 8 }),
      findLowRatings: jest
        .fn()
        .mockResolvedValue([{ reviewId: 'r1', productName: 'Honey', rating: 1, title: 'Leaked' }]),
    };
    logger = createMockLogger();
    service = new CatalogReportService(catalog as unknown as CatalogReportRepository, logger);
  });
  afterEach(() => jest.useRealTimers());

  it('reports each part, money as plain numbers', async () => {
    await expect(service.getCatalog('7d')).resolves.toEqual({
      ok: true,
      data: {
        period: expect.objectContaining({ range: '7d', from: '2026-12-21T18:00:00.000Z' }),
        topProducts: [
          {
            productId: 'p1',
            name: 'Honey',
            units: { current: 6, previous: 4, changePercent: 50 },
            salesPoysha: { current: 90_000, previous: 0, changePercent: null },
          },
        ],
        categories: [{ categoryId: 'c1', name: 'Pantry', salesPoysha: 90_000 }],
        notSelling: { total: 1, items: [{ productId: 'p2', name: 'Ghee', available: 3 }] },
        ratings: {
          average: 4.3,
          count: 8,
          low: [{ reviewId: 'r1', productName: 'Honey', rating: 1, title: 'Leaked' }],
        },
      },
    });
  });

  it('asks for the range, with a limit on every list', async () => {
    await service.getCatalog('7d');

    expect(catalog.findTopProducts).toHaveBeenCalledWith(
      expect.objectContaining({ from: WEEK_START, to: NOW }),
      10,
    );
    expect(catalog.findTopCategories).toHaveBeenCalledWith(WEEK_START, NOW, 8);
    expect(catalog.summariseRatings).toHaveBeenCalledWith(WEEK_START, NOW);
    expect(catalog.findLowRatings).toHaveBeenCalledWith(WEEK_START, NOW, 2, 5);
  });

  it('looks 30 days back for what is not selling, whatever the range', async () => {
    await service.getCatalog('today');

    expect(catalog.findNotSelling).toHaveBeenCalledWith(
      new Date('2026-11-28T18:00:00.000Z'),
      NOW,
      10,
    );
  });

  it('gives no average, rather than zero, without reviews', async () => {
    catalog.summariseRatings.mockResolvedValue({ average: null, count: 0 });

    await expect(service.getCatalog('7d')).resolves.toMatchObject({
      data: { ratings: { average: null, count: 0 } },
    });
  });

  it.each([
    'findTopProducts',
    'findTopCategories',
    'findNotSelling',
    'summariseRatings',
    'findLowRatings',
  ] as const)('answers 503 when %s could not be read', async (read) => {
    catalog[read].mockResolvedValue(null);

    await expect(service.getCatalog('7d')).resolves.toEqual({
      ok: false,
      status: 503,
      message: 'Could not load this part of the dashboard. Please try again.',
    });
  });

  it('turns an unexpected fault into a logged 500', async () => {
    catalog.findTopProducts.mockRejectedValue(new Error('boom'));

    await expect(service.getCatalog('7d')).resolves.toEqual({
      ok: false,
      status: 500,
      message: 'Something went wrong on our end. Please try again.',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
