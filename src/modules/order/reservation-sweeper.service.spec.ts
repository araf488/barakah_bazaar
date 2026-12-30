import { PinoLogger } from 'nestjs-pino';
import { OrderStatus, PaymentStatus } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { createMockLogger } from '../../../test/support/mocks';
import { NotificationService } from '../notification/notification.service';
import { OrderRepository, StockShortfall } from './order.repository';
import { ReservationSweeper } from './reservation-sweeper.service';

const staleOrder = (id: string, status: OrderStatus = OrderStatus.PLACED) =>
  ({ id, status, orderNumber: `BB-20260830-${id}` }) as never;

describe('ReservationSweeper', () => {
  let repository: jest.Mocked<Pick<OrderRepository, 'findExpiredHolds' | 'transition'>>;
  let notifications: { notifyOrderStatus: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let sweeper: ReservationSweeper;

  const sweeperOver = (orders: OrderRepository): ReservationSweeper =>
    new ReservationSweeper(orders, notifications as unknown as NotificationService, logger);

  beforeEach(() => {
    repository = { findExpiredHolds: jest.fn(), transition: jest.fn() };
    logger = createMockLogger();
    notifications = { notifyOrderStatus: jest.fn().mockResolvedValue(undefined) };
    sweeper = sweeperOver(repository as unknown as OrderRepository);
  });

  it('cancels every abandoned order so its stock goes back on sale', async () => {
    repository.findExpiredHolds.mockResolvedValue([staleOrder('ord-1'), staleOrder('ord-2')]);
    repository.transition.mockResolvedValue({} as never);

    await sweeper.sweep();

    expect(repository.transition).toHaveBeenCalledTimes(2);
    expect(repository.transition).toHaveBeenCalledWith(
      'ord-1',
      OrderStatus.PLACED,
      OrderStatus.CANCELLED,
      null,
      'Cancelled automatically: the order was not confirmed in time and the stock was returned.',
    );
  });

  it('cancels from the status the order is actually in, not an assumed one', async () => {
    repository.findExpiredHolds.mockResolvedValue([staleOrder('ord-3', OrderStatus.CONFIRMED)]);
    repository.transition.mockResolvedValue({} as never);

    await sweeper.sweep();

    expect(repository.transition).toHaveBeenCalledWith(
      'ord-3',
      OrderStatus.CONFIRMED,
      OrderStatus.CANCELLED,
      null,
      expect.any(String),
    );
  });

  it('tells the customer, who was not there to see it cancelled', async () => {
    const cancelled = {
      id: 'ord-1',
      userId: 'user-1',
      phone: '+8801712345678',
      orderNumber: 'BB-1',
      recipientName: 'Rahim',
      totalPoysha: 246_000n,
    };
    repository.findExpiredHolds.mockResolvedValue([staleOrder('ord-1')]);
    repository.transition.mockResolvedValue(cancelled as never);

    await sweeper.sweep();

    expect(notifications.notifyOrderStatus).toHaveBeenCalledTimes(1);
    expect(notifications.notifyOrderStatus).toHaveBeenCalledWith('CANCELLED', {
      userId: 'user-1',
      phone: '+8801712345678',
      orderId: 'ord-1',
      orderNumber: 'BB-1',
      recipientName: 'Rahim',
      totalPoysha: 246_000n,
    });
  });

  it.each([
    ['somebody else moved', 'stale' as const],
    ['could not be moved', null],
    ['ran short of stock', new StockShortfall('Dates', 1)],
  ])('tells nobody about an order that %s', async (_what, result) => {
    repository.findExpiredHolds.mockResolvedValue([staleOrder('ord-1')]);
    repository.transition.mockResolvedValue(result);

    await sweeper.sweep();

    expect(notifications.notifyOrderStatus).not.toHaveBeenCalled();
  });

  it('does nothing when no hold has expired', async () => {
    repository.findExpiredHolds.mockResolvedValue([]);

    await sweeper.sweep();

    expect(repository.transition).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('leaves stock held when the holds cannot be read, rather than guessing', async () => {
    repository.findExpiredHolds.mockResolvedValue(null);

    await sweeper.sweep();

    expect(repository.transition).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('keeps sweeping after one order loses a race to a concurrent transition', async () => {
    repository.findExpiredHolds.mockResolvedValue([staleOrder('ord-1'), staleOrder('ord-2')]);
    repository.transition.mockResolvedValueOnce(null).mockResolvedValueOnce({} as never);

    await sweeper.sweep();

    expect(repository.transition).toHaveBeenCalledTimes(2);
    expect(logger.info).toHaveBeenCalledWith(
      { examined: 2, cancelled: 1, skipped: 0 },
      'Released stock held by abandoned orders',
    );
  });

  it('skips an order someone else already moved and carries on with the next', async () => {
    repository.findExpiredHolds.mockResolvedValue([staleOrder('ord-1'), staleOrder('ord-2')]);
    repository.transition.mockResolvedValueOnce('stale').mockResolvedValueOnce({} as never);

    await sweeper.sweep();

    expect(repository.transition).toHaveBeenCalledTimes(2);
    expect(repository.transition).toHaveBeenLastCalledWith(
      'ord-2',
      OrderStatus.PLACED,
      OrderStatus.CANCELLED,
      null,
      expect.any(String),
    );
    expect(logger.info).toHaveBeenCalledWith(
      { examined: 2, cancelled: 1, skipped: 1 },
      'Released stock held by abandoned orders',
    );
  });

  it('swallows a thrown error so a failed tick cannot take the process down', async () => {
    repository.findExpiredHolds.mockRejectedValue(new Error('connection reset'));

    await expect(sweeper.sweep()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalled();
  });

  describe('with the real hold query', () => {
    it('cancels the abandoned orders the query returns', async () => {
      const prisma = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'ord-open' }]),
        order: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'ord-open',
              status: OrderStatus.CONFIRMED,
              paymentStatus: PaymentStatus.PENDING,
            },
          ]),
        },
      };
      const real = new OrderRepository(prisma as unknown as PrismaService, createMockLogger());
      const transition = jest.spyOn(real, 'transition').mockResolvedValue({} as never);

      await sweeperOver(real).sweep();

      expect(transition).toHaveBeenCalledTimes(1);
      expect(transition.mock.calls[0][0]).toBe('ord-open');
    });

    it('re-applies the paid filter on the order read, so a late payment is not cancelled', async () => {
      const orders = [
        { id: 'ord-paid', status: OrderStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID },
        { id: 'ord-open', status: OrderStatus.CONFIRMED, paymentStatus: PaymentStatus.PENDING },
      ];
      const prisma = {
        // Both ids were selected, then the first was paid before the order read.
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'ord-paid' }, { id: 'ord-open' }]),
        // Applies the paymentStatus filter the way the database would.
        order: {
          findMany: jest.fn(({ where }: { where: { paymentStatus: { not: PaymentStatus } } }) =>
            Promise.resolve(
              orders.filter((order) => order.paymentStatus !== where.paymentStatus.not),
            ),
          ),
        },
      };
      const real = new OrderRepository(prisma as unknown as PrismaService, createMockLogger());
      const transition = jest.spyOn(real, 'transition').mockResolvedValue({} as never);

      await sweeperOver(real).sweep();

      expect(transition).toHaveBeenCalledTimes(1);
      expect(transition.mock.calls[0][0]).toBe('ord-open');
    });
  });

  describe('lifecycle', () => {
    afterEach(() => {
      sweeper.onModuleDestroy();
      jest.useRealTimers();
    });

    it('sweeps on a timer once started', async () => {
      jest.useFakeTimers();
      repository.findExpiredHolds.mockResolvedValue([]);

      sweeper.onModuleInit();
      jest.advanceTimersByTime(5 * 60_000);
      await Promise.resolve();

      expect(repository.findExpiredHolds).toHaveBeenCalledTimes(1);
    });

    it('stops sweeping once shut down, so a torn-down app cannot touch the database', async () => {
      jest.useFakeTimers();
      repository.findExpiredHolds.mockResolvedValue([]);

      sweeper.onModuleInit();
      sweeper.onModuleDestroy();
      jest.advanceTimersByTime(60 * 60_000);
      await Promise.resolve();

      expect(repository.findExpiredHolds).not.toHaveBeenCalled();
    });

    it('shuts down cleanly when it was never started', () => {
      expect(() => sweeper.onModuleDestroy()).not.toThrow();
    });
  });
});
