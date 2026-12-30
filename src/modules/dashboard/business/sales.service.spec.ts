import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { ServiceResponse } from '../../../common/types/service-response';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { CustomerReportRepository } from './customer-report.repository';
import { SalesDto } from './sales.dto';
import { SalesRepository } from './sales.repository';
import { SalesService } from './sales.service';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');

const row = (key: string, overrides = {}) => ({
  key,
  orders: 0,
  salesPoysha: 0n,
  placed: 0,
  cancelled: 0,
  ...overrides,
});

const dataOf = (response: ServiceResponse<SalesDto>): SalesDto => {
  if (!response.ok) {
    throw new Error(response.message);
  }
  return response.data;
};

describe('SalesService', () => {
  let sales: {
    findBuckets: jest.Mock;
    findPayments: jest.Mock;
    findHours: jest.Mock;
    findAreas: jest.Mock;
  };
  let customers: { countNew: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: SalesService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    sales = {
      findBuckets: jest
        .fn()
        .mockResolvedValueOnce([
          row('2026-12-28', { orders: 2, salesPoysha: 50_000n, placed: 3, cancelled: 1 }),
          row('2026-12-22', { orders: 1, salesPoysha: 25_001n, placed: 1 }),
        ])
        .mockResolvedValueOnce([row('2026-12-21', { orders: 2, salesPoysha: 60_000n, placed: 2 })]),
      findPayments: jest
        .fn()
        .mockResolvedValue([{ method: 'CASH_ON_DELIVERY', orders: 3, salesPoysha: 75_001n }]),
      findHours: jest.fn().mockResolvedValue([
        { key: '08', orders: 2 },
        { key: '23', orders: 1 },
      ]),
      findAreas: jest.fn().mockResolvedValue([{ district: 'Dhaka', upazila: 'Savar', orders: 3 }]),
    };
    customers = { countNew: jest.fn().mockResolvedValue({ current: 6, previous: 4 }) };
    logger = createMockLogger();
    service = new SalesService(
      sales as unknown as SalesRepository,
      customers as unknown as CustomerReportRepository,
      logger,
    );
  });
  afterEach(() => jest.useRealTimers());

  it('adds the headline numbers up and compares them with the period before', async () => {
    const data = dataOf(await service.getSales('7d', UserRole.SUPER_ADMIN));

    expect(data.orders).toEqual({ current: 3, previous: 2, changePercent: 50 });
    expect(data.salesPoysha).toEqual({ current: 75_001, previous: 60_000, changePercent: 25 });
    expect(data.averageOrderPoysha).toEqual({
      current: 25_000,
      previous: 30_000,
      changePercent: -16.7,
    });
    expect(data.cancellationRate).toEqual({ current: 25, previous: 0, changePercent: null });
    expect(data.newCustomers).toEqual({ current: 6, previous: 4, changePercent: 50 });
  });

  it('says what it covers, and asks for exactly those two stretches', async () => {
    const data = dataOf(await service.getSales('7d', UserRole.SUPER_ADMIN));

    expect(data.period).toEqual({
      range: '7d',
      bucket: 'day',
      from: '2026-12-21T18:00:00.000Z',
      to: '2026-12-28T02:30:00.000Z',
      previousFrom: '2026-12-14T18:00:00.000Z',
      previousTo: '2026-12-21T02:30:00.000Z',
    });
    const current = [new Date('2026-12-21T18:00:00.000Z'), NOW];
    const previous = [new Date('2026-12-14T18:00:00.000Z'), new Date('2026-12-21T02:30:00.000Z')];
    expect(sales.findBuckets.mock.calls).toEqual([
      [...current, 'day'],
      [...previous, 'day'],
    ]);
    expect(customers.countNew).toHaveBeenCalledWith(
      expect.objectContaining({
        from: current[0],
        to: current[1],
        previousFrom: previous[0],
        previousTo: previous[1],
      }),
    );
    expect(sales.findAreas).toHaveBeenCalledWith(...current, 8);
  });

  it('draws every day, empty ones at zero, beside the same day of the week before', async () => {
    const { trend } = dataOf(await service.getSales('7d', UserRole.SUPER_ADMIN));

    expect(trend).toHaveLength(7);
    expect(trend[0]).toEqual({
      key: '2026-12-22',
      previousKey: '2026-12-15',
      orders: 1,
      previousOrders: 0,
      salesPoysha: 25_001,
      previousSalesPoysha: 0,
    });
    expect(trend[1]).toMatchObject({ key: '2026-12-23', orders: 0, salesPoysha: 0 });
    expect(trend[6]).toEqual({
      key: '2026-12-28',
      previousKey: '2026-12-21',
      orders: 2,
      previousOrders: 2,
      salesPoysha: 50_000,
      previousSalesPoysha: 60_000,
    });
  });

  it('goes by the hour for today, up to the hour that has begun', async () => {
    sales.findBuckets.mockReset().mockResolvedValue([row('08', { orders: 1, placed: 1 })]);

    const { trend, period } = dataOf(await service.getSales('today', UserRole.SUPER_ADMIN));

    expect(period.bucket).toBe('hour');
    expect(trend.map((point) => point.key)).toEqual([
      '00',
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
      '08',
    ]);
    expect(trend[8]).toMatchObject({ previousKey: '08', orders: 1, previousOrders: 1 });
  });

  it('fills in the hours and the payment method nobody used', async () => {
    const data = dataOf(await service.getSales('7d', UserRole.MARKETING));

    expect(data.hours).toHaveLength(24);
    expect(data.hours[8]).toBe(2);
    expect(data.hours[23]).toBe(1);
    expect(data.hours[0]).toBe(0);
    expect(data.payments).toEqual([
      { method: 'CASH_ON_DELIVERY', orders: 3, salesPoysha: 75_001 },
      { method: 'SSLCOMMERZ', orders: 0, salesPoysha: 0 },
    ]);
    expect(data.areas).toEqual([{ district: 'Dhaka', upazila: 'Savar', orders: 3 }]);
  });

  it('lists bKash after the others, and only in a period with orders paid by it', async () => {
    sales.findPayments.mockResolvedValue([
      { method: 'BKASH', orders: 1, salesPoysha: 20_000n },
      { method: 'SSLCOMMERZ', orders: 2, salesPoysha: 55_001n },
    ]);

    const data = dataOf(await service.getSales('7d', UserRole.MARKETING));

    expect(data.payments).toEqual([
      { method: 'CASH_ON_DELIVERY', orders: 0, salesPoysha: 0 },
      { method: 'SSLCOMMERZ', orders: 2, salesPoysha: 55_001 },
      { method: 'BKASH', orders: 1, salesPoysha: 20_000 },
    ]);
  });

  it('sends operations the counts and not one money field, nor new customers', async () => {
    const data = dataOf(await service.getSales('7d', UserRole.OPS));

    expect(data.orders.current).toBe(3);
    expect(data.cancellationRate.current).toBe(25);
    expect(Object.keys(data)).toEqual([
      'period',
      'orders',
      'cancellationRate',
      'trend',
      'payments',
      'hours',
      'areas',
    ]);
    expect(JSON.stringify(data)).not.toMatch(/poysha/i);
    expect(customers.countNew).not.toHaveBeenCalled();
  });

  it('gives zeros and no change on an empty database', async () => {
    sales.findBuckets.mockReset().mockResolvedValue([]);
    sales.findPayments.mockResolvedValue([]);
    sales.findHours.mockResolvedValue([]);
    sales.findAreas.mockResolvedValue([]);
    customers.countNew.mockResolvedValue({ current: 0, previous: 0 });
    const zero = { current: 0, previous: 0, changePercent: null };

    const data = dataOf(await service.getSales('30d', UserRole.SUPER_ADMIN));

    expect(data).toMatchObject({
      orders: zero,
      cancellationRate: zero,
      salesPoysha: zero,
      averageOrderPoysha: zero,
      newCustomers: zero,
      areas: [],
    });
    expect(data.trend).toHaveLength(30);
    expect(data.trend.every((point) => point.orders === 0 && point.salesPoysha === 0)).toBe(true);
  });

  it('answers 503 when the new customers could not be counted', async () => {
    customers.countNew.mockResolvedValue(null);

    await expect(service.getSales('7d', UserRole.SUPER_ADMIN)).resolves.toMatchObject({
      ok: false,
      status: HttpStatus.SERVICE_UNAVAILABLE,
    });
  });

  it.each(['findBuckets', 'findPayments', 'findHours', 'findAreas'] as const)(
    'answers 503 when %s could not be read',
    async (read) => {
      sales[read].mockReset().mockResolvedValue(null);

      await expect(service.getSales('7d', UserRole.SUPER_ADMIN)).resolves.toEqual({
        ok: false,
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Could not load this part of the dashboard. Please try again.',
      });
    },
  );

  it('turns an unexpected fault into a logged 500', async () => {
    sales.findAreas.mockRejectedValue(new Error('boom'));

    await expect(service.getSales('7d', UserRole.SUPER_ADMIN)).resolves.toEqual({
      ok: false,
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Something went wrong on our end. Please try again.',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
