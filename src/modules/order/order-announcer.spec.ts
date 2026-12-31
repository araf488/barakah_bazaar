import { createMockLogger } from '../../../test/support/mocks';
import { NotificationService } from '../notification/notification.service';
import { OrderAnnouncer } from './order-announcer';
import { OrderWithDetail } from './order.repository';

const order = {
  id: 'ord-1',
  userId: null,
  guestEmail: 'guest@example.com',
  guestLanguage: 'EN',
  phone: '+8801712345678',
  orderNumber: 'BB-1',
  recipientName: 'Test Guest',
  status: 'CONFIRMED',
  totalPoysha: 100n,
} as unknown as OrderWithDetail;

describe('OrderAnnouncer', () => {
  it('says whose order it is and where it got to', async () => {
    const notifyOrderStatus = jest.fn().mockResolvedValue(undefined);

    await new OrderAnnouncer(
      { notifyOrderStatus } as unknown as NotificationService,
      createMockLogger(),
    ).announce(order);

    expect(notifyOrderStatus).toHaveBeenCalledWith('CONFIRMED', {
      userId: null,
      guestEmail: 'guest@example.com',
      guestLanguage: 'EN',
      phone: '+8801712345678',
      orderId: 'ord-1',
      orderNumber: 'BB-1',
      recipientName: 'Test Guest',
      totalPoysha: 100n,
    });
  });

  it('never throws: the order is already written', async () => {
    const logger = createMockLogger();
    const notifyOrderStatus = jest.fn().mockRejectedValue(new Error('boom'));

    await expect(
      new OrderAnnouncer({ notifyOrderStatus } as unknown as NotificationService, logger).announce(
        order,
      ),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
