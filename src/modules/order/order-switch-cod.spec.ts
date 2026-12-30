import {
  OrderStatus,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
} from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { createMockLogger } from '../../../test/support/mocks';
import { AuditLogRepository } from '../admin/audit-log.repository';
import { PaymentRepository } from '../payment/payment.repository';
import { OrderRepository } from './order.repository';

/**
 * Review Focus 5, with the real rules on both sides. One in-memory order row is shared by the
 * real `OrderRepository.switchToCod` and the real `PaymentRepository.captureAttempt`; neither
 * is stubbed, so the test fails if either side's eligibility condition changes.
 */
describe('a bKash attempt that completes after the order switched to cash on delivery', () => {
  const holdUntil = new Date('2026-10-24T10:00:00.000Z');

  let row: { status: OrderStatus; paymentMethod: PaymentMethod; paymentStatus: PaymentStatus };
  let orderRepository: OrderRepository;
  let paymentRepository: PaymentRepository;
  let chargeUpdates: jest.Mock;
  let confirmations: jest.Mock;

  /** Applies a Prisma `where` of equality and `not` terms to the shared row. */
  const matches = (where: Record<string, unknown>): boolean =>
    Object.entries(where)
      .filter(([key]) => key !== 'id')
      .every(([key, value]) => {
        const held = (row as Record<string, unknown>)[key];
        return typeof value === 'object' && value !== null && 'not' in value
          ? held !== value.not
          : held === value;
      });

  beforeEach(() => {
    row = {
      status: OrderStatus.PLACED,
      paymentMethod: PaymentMethod.BKASH,
      paymentStatus: PaymentStatus.PENDING,
    };
    chargeUpdates = jest.fn();
    confirmations = jest.fn();

    const orderTx = {
      order: {
        updateMany: jest.fn(({ where, data }: { where: Record<string, unknown>; data: object }) => {
          if (!matches(where)) {
            return Promise.resolve({ count: 0 });
          }
          Object.assign(row, data);
          return Promise.resolve({ count: 1 });
        }),
        findUniqueOrThrow: jest.fn(() => Promise.resolve({ id: 'ord-1', ...row })),
      },
      stockReservation: { updateMany: jest.fn() },
      orderEvent: { create: jest.fn() },
    };

    const paymentTx = {
      paymentTransaction: {
        updateMany: jest.fn((args: unknown) => {
          chargeUpdates(args);
          return Promise.resolve({ count: 1 });
        }),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({ id: 'pay-1', orderId: 'ord-1', method: PaymentMethod.BKASH }),
        count: jest.fn().mockResolvedValue(0),
      },
      $queryRaw: jest.fn(() =>
        Promise.resolve([
          {
            status: row.status,
            payment_method: row.paymentMethod,
            payment_status: row.paymentStatus,
          },
        ]),
      ),
      order: {
        updateMany: jest.fn((args: { data: object }) => {
          confirmations(args);
          Object.assign(row, args.data);
          return Promise.resolve({ count: 1 });
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'ord-1' }),
      },
      orderEvent: { create: jest.fn() },
    };

    const transactionOver =
      (tx: object) =>
      (fn: (client: object) => unknown): unknown =>
        fn(tx);

    orderRepository = new OrderRepository(
      { $transaction: jest.fn(transactionOver(orderTx)) } as unknown as PrismaService,
      createMockLogger(),
    );
    paymentRepository = new PaymentRepository(
      { $transaction: jest.fn(transactionOver(paymentTx)) } as unknown as PrismaService,
      { appendWithin: jest.fn() } as unknown as AuditLogRepository,
      createMockLogger(),
    );
  });

  it('pays the order after all, which is an online order again', async () => {
    await orderRepository.switchToCod('ord-1', holdUntil);
    expect(row.paymentMethod).toBe(PaymentMethod.CASH_ON_DELIVERY);

    await expect(paymentRepository.captureAttempt('pay-1', 'TRX1', false)).resolves.toEqual({
      kind: 'confirmed',
      order: { id: 'ord-1' },
    });

    expect(chargeUpdates).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          direction: PaymentDirection.CHARGE,
          status: { in: ['PENDING', 'FAILED', 'CANCELLED'] },
        }) as object,
      }),
    );
    expect(row).toEqual({
      status: OrderStatus.CONFIRMED,
      paymentMethod: PaymentMethod.BKASH,
      paymentStatus: PaymentStatus.PAID,
    });
  });

  it('is answered refund-due once the rider has set out: the order stays cash on delivery', async () => {
    await orderRepository.switchToCod('ord-1', holdUntil);
    row.status = OrderStatus.DISPATCHED;

    await expect(paymentRepository.captureAttempt('pay-1', 'TRX1', false)).resolves.toEqual({
      kind: 'refund-due',
      orderId: 'ord-1',
    });

    expect(confirmations).not.toHaveBeenCalled();
    expect(row).toEqual({
      status: OrderStatus.DISPATCHED,
      paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      paymentStatus: PaymentStatus.PENDING,
    });
  });

  it('has the switch answer stale when the payment confirmed the order first', async () => {
    row = {
      status: OrderStatus.CONFIRMED,
      paymentMethod: PaymentMethod.BKASH,
      paymentStatus: PaymentStatus.PAID,
    };

    await expect(orderRepository.switchToCod('ord-1', holdUntil)).resolves.toBe('stale');
    expect(row.paymentMethod).toBe(PaymentMethod.BKASH);
  });
});
