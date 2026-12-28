import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { CustomerReportRepository } from './customer-report.repository';
import { CustomerReportService } from './customer-report.service';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');
const UNAVAILABLE = {
  ok: false,
  status: 503,
  message: 'Could not load this part of the dashboard. Please try again.',
};
const UNEXPECTED = {
  ok: false,
  status: 500,
  message: 'Something went wrong on our end. Please try again.',
};

describe('CustomerReportService', () => {
  let customers: {
    countOrdering: jest.Mock;
    findAbandonedCarts: jest.Mock;
    findNewest: jest.Mock;
  };
  let logger: jest.Mocked<PinoLogger>;
  let service: CustomerReportService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    customers = {
      countOrdering: jest.fn().mockResolvedValue({ ordering: 9, returning: 3 }),
      findAbandonedCarts: jest.fn().mockResolvedValue({ count: 2, valuePoysha: 45_000n }),
      findNewest: jest.fn(),
    };
    logger = createMockLogger();
    service = new CustomerReportService(customers as unknown as CustomerReportRepository, logger);
  });
  afterEach(() => jest.useRealTimers());

  it('splits those who ordered into first-time and returning', async () => {
    await expect(service.getCustomers('7d')).resolves.toEqual({
      ok: true,
      data: {
        period: expect.objectContaining({ range: '7d' }),
        firstTime: 6,
        returning: 3,
        repeatRate: 33.3,
        abandonedCarts: { count: 2, valuePoysha: 45_000 },
      },
    });
    expect(customers.countOrdering).toHaveBeenCalledWith(new Date('2026-12-21T18:00:00.000Z'), NOW);
  });

  it('looks for abandoned baskets a day to a week back, whatever the range', async () => {
    await service.getCustomers('90d');

    expect(customers.findAbandonedCarts).toHaveBeenCalledWith(
      new Date('2026-12-21T02:30:00.000Z'),
      new Date('2026-12-27T02:30:00.000Z'),
    );
  });

  it('gives no repeat rate, rather than zero, when nobody ordered', async () => {
    customers.countOrdering.mockResolvedValue({ ordering: 0, returning: 0 });

    await expect(service.getCustomers('7d')).resolves.toMatchObject({
      data: { firstTime: 0, returning: 0, repeatRate: null },
    });
  });

  it.each(['countOrdering', 'findAbandonedCarts'] as const)(
    'answers 503 when %s could not be read',
    async (read) => {
      customers[read].mockResolvedValue(null);
      await expect(service.getCustomers('7d')).resolves.toEqual(UNAVAILABLE);
    },
  );

  it('says whether each new customer can be reached, not how', async () => {
    customers.findNewest.mockResolvedValue([
      {
        id: 'user-1',
        fullName: null,
        createdAt: new Date('2026-12-28T01:00:00.000Z'),
        emailVerifiedAt: new Date('2026-12-28T01:05:00.000Z'),
        phoneVerifiedAt: null,
      },
    ]);

    await expect(service.getNewCustomers()).resolves.toEqual({
      ok: true,
      data: {
        items: [
          {
            id: 'user-1',
            fullName: null,
            createdAt: '2026-12-28T01:00:00.000Z',
            emailVerified: true,
            phoneVerified: false,
          },
        ],
      },
    });
    expect(customers.findNewest).toHaveBeenCalledWith(5);
  });

  it('answers 503 when the new customers could not be read', async () => {
    customers.findNewest.mockResolvedValue(null);
    await expect(service.getNewCustomers()).resolves.toEqual(UNAVAILABLE);
  });

  it('turns an unexpected fault into a logged 500', async () => {
    customers.countOrdering.mockRejectedValue(new Error('boom'));
    customers.findNewest.mockRejectedValue(new Error('boom'));

    await expect(service.getCustomers('7d')).resolves.toEqual(UNEXPECTED);
    await expect(service.getNewCustomers()).resolves.toEqual(UNEXPECTED);
    expect(logger.error).toHaveBeenCalledTimes(2);
  });
});
