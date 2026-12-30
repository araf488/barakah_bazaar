import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { PaymentService } from '../../payment/payment.service';
import { StockRepository } from './stock.repository';
import { TodayRepository } from './today.repository';
import { TodayService } from './today.service';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');
const MINUTE = 60_000;

const ago = (minutes: number): Date => new Date(NOW.getTime() - minutes * MINUTE);

const UNAVAILABLE = {
  ok: false,
  status: HttpStatus.SERVICE_UNAVAILABLE,
  message: 'Could not load this part of the dashboard. Please try again.',
};
const UNEXPECTED = {
  ok: false,
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  message: 'Something went wrong on our end. Please try again.',
};

const slotRow = (overrides = {}) => ({
  id: 'slot-1',
  label: 'Morning',
  warehouse: 'Gulshan',
  startMinute: 600,
  endMinute: 720,
  cutoffMinutes: 60,
  capacity: 20,
  booked: 14,
  open: 3,
  ...overrides,
});

const queueRow = (overrides = {}) => ({
  orderId: 'ord-1',
  orderNumber: 'BB-20261228-000041',
  status: 'CONFIRMED',
  itemCount: 3,
  area: 'Dhanmondi',
  slotLabel: 'Morning',
  overdue: false,
  placedAt: ago(42),
  ...overrides,
});

describe('TodayService', () => {
  let today: {
    findSlots: jest.Mock;
    findQueue: jest.Mock;
    countProblems: jest.Mock;
    findWaitingReviews: jest.Mock;
  };
  let stock: { findOutOfStock: jest.Mock; findLow: jest.Mock; findExpiring: jest.Mock };
  let payments: { countStuckRefunds: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: TodayService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    today = {
      findSlots: jest.fn().mockResolvedValue([]),
      findQueue: jest.fn().mockResolvedValue({ total: 0, items: [] }),
      countProblems: jest.fn().mockResolvedValue({
        unconfirmed: 3,
        pickingTooLong: 1,
        dispatchedTooLong: 2,
        failedMessages: 4,
        unpaidOnline: 5,
        heldPayments: 7,
      }),
      findWaitingReviews: jest.fn().mockResolvedValue({ waiting: 0, oldestCreatedAt: null }),
    };
    stock = {
      findOutOfStock: jest.fn().mockResolvedValue({ total: 0, items: [] }),
      findLow: jest.fn().mockResolvedValue({ total: 0, items: [] }),
      findExpiring: jest.fn().mockResolvedValue({ total: 0, items: [] }),
    };
    payments = { countStuckRefunds: jest.fn().mockResolvedValue({ ok: true, data: 6 }) };
    logger = createMockLogger();
    service = new TodayService(
      today as unknown as TodayRepository,
      stock as unknown as StockRepository,
      payments as unknown as PaymentService,
      logger,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('getToday', () => {
    it('asks for the Dhaka day and weekday, not the UTC ones', async () => {
      // 01:00 on Tuesday in Dhaka is still Monday in UTC.
      jest.setSystemTime(new Date('2026-12-28T19:00:00.000Z'));

      await service.getToday();

      expect(today.findSlots).toHaveBeenCalledWith('2026-12-29', 2);
      expect(today.findQueue).toHaveBeenCalledWith('2026-12-29', 20);
    });

    it('shows each slot with the minutes left to order into it', async () => {
      today.findSlots.mockResolvedValue([slotRow()]);

      const result = await service.getToday();

      expect(result).toEqual({
        ok: true,
        data: {
          generatedAt: '2026-12-28T02:30:00.000Z',
          slots: [
            {
              id: 'slot-1',
              label: 'Morning',
              warehouse: 'Gulshan',
              startMinute: 600,
              endMinute: 720,
              booked: 14,
              capacity: 20,
              open: 3,
              minutesToCutoff: 30,
              atRisk: false,
            },
          ],
          queue: { total: 0, items: [] },
        },
      });
    });

    it.each([
      ['starting in 60 minutes', { startMinute: 570 }, false],
      ['starting in 59 minutes', { startMinute: 569 }, true],
      ['already started', { startMinute: 480 }, true],
      ['starting soon with everything sent', { startMinute: 540, open: 0 }, false],
    ])('flags or not a slot %s', async (_name, overrides, atRisk) => {
      today.findSlots.mockResolvedValue([slotRow(overrides)]);

      const result = await service.getToday();

      expect(result.ok && result.data.slots[0].atRisk).toBe(atRisk);
    });

    it('lists the queue in the order the repository ranked it, on a day with no slots too', async () => {
      today.findQueue.mockResolvedValue({
        total: 31,
        items: [
          queueRow({ orderId: 'late', overdue: true }),
          queueRow({ orderId: 'none', slotLabel: null }),
        ],
      });

      const result = await service.getToday();

      expect(result.ok && result.data.slots).toEqual([]);
      expect(result.ok && result.data.queue).toEqual({
        total: 31,
        items: [
          {
            orderId: 'late',
            orderNumber: 'BB-20261228-000041',
            status: 'CONFIRMED',
            itemCount: 3,
            area: 'Dhanmondi',
            slotLabel: 'Morning',
            overdue: true,
            placedAt: '2026-12-28T01:48:00.000Z',
          },
          expect.objectContaining({ orderId: 'none', slotLabel: null, overdue: false }),
        ],
      });
    });

    it.each(['findSlots', 'findQueue'] as const)('answers 503 when %s fails', async (method) => {
      today[method].mockResolvedValue(null);

      await expect(service.getToday()).resolves.toEqual(UNAVAILABLE);
    });

    it('answers 500 and logs when something throws', async () => {
      today.findSlots.mockRejectedValue(new Error('boom'));

      await expect(service.getToday()).resolves.toEqual(UNEXPECTED);
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('getProblems', () => {
    it('measures each problem from its own threshold', async () => {
      await service.getProblems(UserRole.OPS);

      expect(today.countProblems).toHaveBeenCalledWith({
        unconfirmedBefore: ago(30),
        pickingBefore: ago(120),
        dispatchedBefore: ago(360),
        unpaidBefore: ago(15),
        failedAfter: ago(24 * 60),
      });
    });

    it.each([UserRole.SUPER_ADMIN, UserRole.OPS])('gives %s every count', async (role) => {
      await expect(service.getProblems(role)).resolves.toEqual({
        ok: true,
        data: {
          unconfirmed: 3,
          pickingTooLong: 1,
          dispatchedTooLong: 2,
          failedMessages: 4,
          unpaidOnline: 5,
          heldPayments: 7,
          stuckRefunds: 6,
        },
      });
    });

    it('leaves the payment counts out for support, rather than sending zero', async () => {
      const result = await service.getProblems(UserRole.SUPPORT);

      expect(result).toEqual({
        ok: true,
        data: { unconfirmed: 3, pickingTooLong: 1, dispatchedTooLong: 2, failedMessages: 4 },
      });
      expect(payments.countStuckRefunds).not.toHaveBeenCalled();
    });

    it('answers 503 when the counts cannot be read', async () => {
      today.countProblems.mockResolvedValue(null);

      await expect(service.getProblems(UserRole.SUPPORT)).resolves.toEqual(UNAVAILABLE);
    });

    it('answers 503 when the stuck refunds cannot be read', async () => {
      payments.countStuckRefunds.mockResolvedValue({ ok: false, status: 503, message: 'x' });

      await expect(service.getProblems(UserRole.OPS)).resolves.toEqual(UNAVAILABLE);
    });

    it('answers 500 and logs when something throws', async () => {
      today.countProblems.mockRejectedValue(new Error('boom'));

      await expect(service.getProblems(UserRole.OPS)).resolves.toEqual(UNEXPECTED);
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('getStock', () => {
    const item = { productId: 'p1', name: 'Doi', variant: '500g', warehouse: 'Gulshan' };

    it('asks for ten rows of each, low stock at five by default, expiry within seven days', async () => {
      await service.getStock();

      expect(stock.findOutOfStock).toHaveBeenCalledWith(NOW, 10);
      expect(stock.findLow).toHaveBeenCalledWith(NOW, 10);
      expect(stock.findExpiring).toHaveBeenCalledWith(new Date('2027-01-04T02:30:00.000Z'), 10);
    });

    it('marks a batch urgent within three days, and when it has already expired', async () => {
      const batch = (expiresAt: string) => ({
        ...item,
        quantity: 4,
        expiresAt: new Date(expiresAt),
      });
      stock.findExpiring.mockResolvedValue({
        total: 12,
        items: [
          batch('2026-12-27T00:00:00.000Z'),
          batch('2026-12-31T02:30:00.000Z'),
          batch('2026-12-31T02:30:00.001Z'),
        ],
      });

      const result = await service.getStock();

      expect(result.ok && result.data.expiring.total).toBe(12);
      expect(result.ok && result.data.expiring.items.map((row) => row.urgent)).toEqual([
        true,
        true,
        false,
      ]);
      expect(result.ok && result.data.expiring.items[0]).toEqual({
        ...item,
        quantity: 4,
        expiresAt: '2026-12-27T00:00:00.000Z',
        urgent: true,
      });
    });

    it('passes the other two lists through with their totals', async () => {
      const out = { total: 1, items: [{ ...item, available: 0 }] };
      const low = { total: 2, items: [{ ...item, available: 3 }] };
      stock.findOutOfStock.mockResolvedValue(out);
      stock.findLow.mockResolvedValue(low);

      await expect(service.getStock()).resolves.toEqual({
        ok: true,
        data: { outOfStock: out, low, expiring: { total: 0, items: [] } },
      });
    });

    it.each(['findOutOfStock', 'findLow', 'findExpiring'] as const)(
      'answers 503 when %s fails',
      async (method) => {
        stock[method].mockResolvedValue(null);

        await expect(service.getStock()).resolves.toEqual(UNAVAILABLE);
      },
    );

    it('answers 500 and logs when something throws', async () => {
      stock.findLow.mockRejectedValue(new Error('boom'));

      await expect(service.getStock()).resolves.toEqual(UNEXPECTED);
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('getReviews', () => {
    it('gives the count and the oldest one', async () => {
      today.findWaitingReviews.mockResolvedValue({ waiting: 4, oldestCreatedAt: ago(60) });

      await expect(service.getReviews()).resolves.toEqual({
        ok: true,
        data: { waiting: 4, oldestCreatedAt: '2026-12-28T01:30:00.000Z' },
      });
    });

    it('has no oldest one when nothing waits', async () => {
      await expect(service.getReviews()).resolves.toEqual({
        ok: true,
        data: { waiting: 0, oldestCreatedAt: null },
      });
    });

    it('answers 503 when they cannot be read', async () => {
      today.findWaitingReviews.mockResolvedValue(null);

      await expect(service.getReviews()).resolves.toEqual(UNAVAILABLE);
    });

    it('answers 500 and logs when something throws', async () => {
      today.findWaitingReviews.mockRejectedValue(new Error('boom'));

      await expect(service.getReviews()).resolves.toEqual(UNEXPECTED);
      expect(logger.error).toHaveBeenCalled();
    });
  });
});
