import { PinoLogger } from 'nestjs-pino';
import { createMockConfig, createMockLogger } from '../../../test/support/mocks';
import {
  Language,
  Notification,
  NotificationChannel,
  OrderStatus,
  UserRole,
} from '../../infra/prisma/prisma-client';
import { OrderRepository } from '../order/order.repository';
import { NotificationRepository } from './notification.repository';
import { OrderEmailService } from './order-email.service';

const reader = (overrides: Record<string, unknown> = {}) => ({
  email: 'aisha@example.com',
  emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
  fullName: 'Aisha Rahman',
  preferredLanguage: Language.EN,
  role: UserRole.CUSTOMER,
  ...overrides,
});

const order = {
  id: 'ord-1',
  orderNumber: 'BB-1',
  status: OrderStatus.PLACED,
  paymentMethod: 'CASH_ON_DELIVERY',
  paymentStatus: 'PENDING',
  paymentHeldAt: null,
  placedAt: new Date('2026-12-30T08:00:00.000Z'),
  deliveredAt: null,
  cancelledAt: null,
  events: [],
  payments: [],
  userId: 'user-1',
  deliveryDate: null,
  deliverySlot: null,
  recipientName: 'Rahim',
  addressLine: 'House 12',
  area: null,
  upazila: 'Savar',
  district: 'Dhaka',
  postCode: null,
  items: [],
  redemptions: [],
  subtotalPoysha: 100n,
  deliveryFeePoysha: 0n,
  discountPoysha: 0n,
  totalPoysha: 100n,
};

const account = { userId: 'user-1', guestEmail: null, guestLanguage: null };
const guest = { userId: null, guestEmail: 'guest@example.com', guestLanguage: Language.BN };

/** A cancelled order with the one refund an email is about. */
const refunded = {
  ...order,
  status: OrderStatus.CANCELLED,
  paymentMethod: 'SSLCOMMERZ',
  paymentStatus: 'REFUNDED',
  payments: [
    {
      method: 'SSLCOMMERZ',
      amountPoysha: 100n,
      capturedAt: new Date('2026-12-31T08:00:00.000Z'),
    },
  ],
};

/** The row as the database answers it: whatever was recorded, with an id. */
const row = (overrides: Partial<Notification> = {}): Notification =>
  ({
    id: 'ntf-1',
    userId: 'user-1',
    channel: NotificationChannel.EMAIL,
    templateId: 'order.placed',
    language: Language.EN,
    recipient: 'aisha@example.com',
    attempts: 0,
    referenceType: 'Order',
    referenceId: 'ord-1',
    ...overrides,
  }) as Notification;

const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
};

describe('OrderEmailService', () => {
  let repository: {
    findEmailReader: jest.Mock;
    record: jest.Mock;
    wasRecorded: jest.Mock;
    markSent: jest.Mock;
    markFailed: jest.Mock;
  };
  let orders: { findForEmail: jest.Mock; findForRefundEmail: jest.Mock };
  let email: { send: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: OrderEmailService;

  const build = (provider: string): OrderEmailService =>
    new OrderEmailService(
      repository as unknown as NotificationRepository,
      orders as unknown as OrderRepository,
      email,
      createMockConfig({
        APP_PUBLIC_BASE_URL: 'https://shop.example.com',
        PAYMENT_PROVIDER: provider,
      }),
      logger,
    );

  beforeEach(() => {
    repository = {
      findEmailReader: jest.fn().mockResolvedValue(reader()),
      record: jest.fn((data: Partial<Notification>) => Promise.resolve(row(data))),
      wasRecorded: jest.fn().mockResolvedValue(false),
      markSent: jest.fn().mockResolvedValue(true),
      markFailed: jest.fn().mockResolvedValue(true),
    };
    orders = {
      findForEmail: jest.fn().mockResolvedValue(order),
      findForRefundEmail: jest.fn().mockResolvedValue(refunded),
    };
    email = { send: jest.fn().mockResolvedValue(true) };
    logger = createMockLogger();
    service = build('noop');
  });

  describe('announce', () => {
    it('records the email first, then sends it and marks it sent', async () => {
      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(repository.record).toHaveBeenCalledWith({
        userId: 'user-1',
        channel: 'EMAIL',
        templateId: 'order.placed',
        language: 'EN',
        recipient: 'aisha@example.com',
        referenceType: 'Order',
        referenceId: 'ord-1',
      });
      expect(repository.record.mock.invocationCallOrder[0]).toBeLessThan(
        email.send.mock.invocationCallOrder[0],
      );
      const sent = email.send.mock.calls[0][0];
      expect(sent.to).toBe('aisha@example.com');
      expect(sent.subject).toBe('We have your order BB-1');
      expect(sent.body).toContain('Hello Aisha,');
      expect(sent.body).toContain('\nhttps://shop.example.com/en/account/orders/ord-1\n');
      expect(repository.markSent).toHaveBeenCalledWith('ntf-1');
    });

    it('writes in Bangla to a customer who reads Bangla, with a link to the Bangla shop', async () => {
      repository.findEmailReader.mockResolvedValue(reader({ preferredLanguage: Language.BN }));
      orders.findForEmail.mockResolvedValue({ ...order, status: OrderStatus.CONFIRMED });

      await service.announce(OrderStatus.CONFIRMED, 'ord-1', account);
      await flush();

      const sent = email.send.mock.calls[0][0];
      expect(sent.subject).toBe('অর্ডার BB-1 নিশ্চিত হয়েছে');
      expect(sent.body).toContain('\nhttps://shop.example.com/bn/account/orders/ord-1\n');
    });

    it('sends an unpaid online order the link to its payment page', async () => {
      orders.findForEmail.mockResolvedValue({ ...order, paymentMethod: 'SSLCOMMERZ' });

      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(email.send.mock.calls[0][0].body).toContain(
        '\nhttps://shop.example.com/en/checkout/pay/ord-1\n',
      );
    });

    it.each([OrderStatus.PLACED, OrderStatus.CONFIRMED])(
      'offers a %s cash order the way to pay online, when the shop takes it',
      async (status) => {
        service = build('sslcommerz');
        orders.findForEmail.mockResolvedValue({ ...order, status, totalPoysha: 1_000n });

        await service.announce(status, 'ord-1', account);
        await flush();

        expect(email.send.mock.calls[0][0].body).toContain(
          '\nPay online here:\nhttps://shop.example.com/en/checkout/pay/ord-1\n',
        );
      },
    );

    it.each([
      ['nothing online is on', 'noop', 1_000n],
      ['the order is too small for the provider', 'sslcommerz', 999n],
    ])('offers no such thing when %s', async (_why, provider, totalPoysha) => {
      service = build(provider);
      orders.findForEmail.mockResolvedValue({ ...order, totalPoysha });

      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(email.send.mock.calls[0][0].body).not.toContain('/checkout/pay/');
    });

    it('links a delivered order to the reviews page', async () => {
      orders.findForEmail.mockResolvedValue({
        ...order,
        status: OrderStatus.DELIVERED,
        deliveredAt: new Date('2026-12-31T08:00:00.000Z'),
      });

      await service.announce(OrderStatus.DELIVERED, 'ord-1', account);
      await flush();

      const sent = email.send.mock.calls[0][0];
      expect(sent.subject).toBe('Order BB-1 was delivered');
      expect(sent.body).toContain('\nhttps://shop.example.com/en/account/reviews\n');
    });

    it('does not keep a checkout waiting for the mail server', async () => {
      const answers: ((accepted: boolean) => void)[] = [];
      email.send.mockReturnValue(
        new Promise<boolean>((resolve) => {
          answers.push(resolve);
        }),
      );

      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(email.send).toHaveBeenCalledTimes(1);
      expect(repository.markSent).not.toHaveBeenCalled();
      answers[0]?.(true);
      await flush();
      expect(repository.markSent).toHaveBeenCalledWith('ntf-1');
    });

    it.each([
      ['an address its owner never confirmed', reader({ emailVerifiedAt: null })],
      ['an account with no address', reader({ email: '' })],
      ['an account that is gone', undefined],
      ['an account that could not be read', null],
    ])('sends and records nothing for %s', async (_who, answer) => {
      repository.findEmailReader.mockResolvedValue(answer);

      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(repository.record).not.toHaveBeenCalled();
      expect(email.send).not.toHaveBeenCalled();
    });

    it.each([OrderStatus.PICKING, OrderStatus.REFUNDED])(
      'has no email for %s yet, and reads nothing to find out',
      async (status) => {
        await service.announce(status, 'ord-1', account);

        expect(repository.findEmailReader).not.toHaveBeenCalled();
      },
    );

    it('does not send what it could not record', async () => {
      repository.record.mockResolvedValue(null);

      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(email.send).not.toHaveBeenCalled();
    });

    it.each([
      ['turns the email away', (): Promise<boolean> => Promise.resolve(false)],
      ['breaks', (): Promise<boolean> => Promise.reject(new Error('smtp down'))],
    ])('marks it failed, for the sweep, when the mail server %s', async (_how, answer) => {
      email.send.mockImplementation(answer);

      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(repository.markFailed).toHaveBeenCalledWith(
        'ntf-1',
        0,
        'Gateway did not accept the message',
      );
      expect(repository.markSent).not.toHaveBeenCalled();
    });

    it('leaves the row as it is when the order cannot be read, so the sweep tries again', async () => {
      orders.findForEmail.mockResolvedValue(null);

      await service.announce(OrderStatus.PLACED, 'ord-1', account);
      await flush();

      expect(email.send).not.toHaveBeenCalled();
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it('writes to the address a guest left, naming nobody and no home', async () => {
      orders.findForEmail.mockResolvedValue({ ...order, ...guest });

      await service.announce(OrderStatus.PLACED, 'ord-1', guest);
      await flush();

      expect(repository.findEmailReader).not.toHaveBeenCalled();
      expect(repository.record).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null, language: 'BN', recipient: 'guest@example.com' }),
      );
      const sent = email.send.mock.calls[0][0];
      expect(sent.to).toBe('guest@example.com');
      expect(sent.body).toContain('\nhttps://shop.example.com/bn/track-order?order=BB-1\n');
      expect(sent.body).not.toContain('/account/');
      expect(sent.body).not.toContain('Rahim');
      expect(sent.body).not.toContain('House 12');
    });

    it('sends a guest who still has to pay to the same page', async () => {
      const unpaid = {
        ...order,
        ...guest,
        guestLanguage: Language.EN,
        paymentMethod: 'SSLCOMMERZ',
      };
      orders.findForEmail.mockResolvedValue(unpaid);

      await service.announce(OrderStatus.PLACED, 'ord-1', unpaid);
      await flush();

      expect(email.send.mock.calls[0][0].body).toContain(
        '\nPay for this order here:\nhttps://shop.example.com/en/track-order?order=BB-1\n',
      );
    });

    it('sends nothing for a guest who left no address', async () => {
      await service.announce(OrderStatus.PLACED, 'ord-1', { ...guest, guestEmail: null });

      expect(repository.record).not.toHaveBeenCalled();
    });

    it('never throws, whatever breaks', async () => {
      repository.findEmailReader.mockRejectedValue(new Error('boom'));

      await expect(service.announce(OrderStatus.PLACED, 'ord-1', account)).resolves.toBeUndefined();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('announcePaymentReceived', () => {
    const paidOnline = {
      ...order,
      status: OrderStatus.PICKING,
      paymentMethod: 'SSLCOMMERZ',
      paymentStatus: 'PAID',
    };

    it('tells the owner of the order that the rider asks for nothing', async () => {
      orders.findForEmail.mockResolvedValue(paidOnline);

      await service.announcePaymentReceived('ord-1');
      await flush();

      expect(repository.record.mock.calls[0][0]).toMatchObject({
        userId: 'user-1',
        channel: 'EMAIL',
        templateId: 'order.payment_received',
        referenceType: 'Order',
        referenceId: 'ord-1',
      });
      const sent = email.send.mock.calls[0][0];
      expect(sent.subject).toBe('We have your payment for order BB-1');
      expect(sent.body).toContain('there is nothing to pay when your order arrives.');
    });

    it.each([
      ['is still a cash order', order],
      ['was cancelled', { ...paidOnline, status: OrderStatus.CANCELLED }],
      ['could not be read', null],
    ])('sends nothing when the order %s', async (_why, found) => {
      orders.findForEmail.mockResolvedValue(found);

      await service.announcePaymentReceived('ord-1');
      await flush();

      expect(repository.record).not.toHaveBeenCalled();
    });

    it('never throws', async () => {
      orders.findForEmail.mockRejectedValue(new Error('boom'));

      await expect(service.announcePaymentReceived('ord-1')).resolves.toBeUndefined();
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: 'ord-1' }),
        'Exception occurred in OrderEmailService.announcePaymentReceived',
      );
    });
  });

  describe('announcePaymentFailure', () => {
    const unpaid = { ...order, paymentMethod: 'SSLCOMMERZ' };

    beforeEach(() => orders.findForEmail.mockResolvedValue(unpaid));

    it('tells the owner of the order, with the link to pay', async () => {
      await service.announcePaymentFailure('ord-1');
      await flush();

      expect(repository.findEmailReader).toHaveBeenCalledWith('user-1');
      expect(repository.record.mock.calls[0][0]).toMatchObject({
        userId: 'user-1',
        channel: 'EMAIL',
        templateId: 'order.payment_failed',
        referenceId: 'ord-1',
      });
      const sent = email.send.mock.calls[0][0];
      expect(sent.subject).toBe('The payment for order BB-1 did not go through');
      expect(sent.body).toContain('\nhttps://shop.example.com/en/checkout/pay/ord-1\n');
    });

    it.each([
      ['it was already told once', true],
      ['nobody can say whether it was', null],
    ])('sends nothing when %s', async (_why, told) => {
      repository.wasRecorded.mockResolvedValue(told);

      await service.announcePaymentFailure('ord-1');
      await flush();

      expect(repository.wasRecorded).toHaveBeenCalledWith({
        channel: 'EMAIL',
        templateId: 'order.payment_failed',
        referenceType: 'Order',
        referenceId: 'ord-1',
      });
      expect(repository.record).not.toHaveBeenCalled();
    });

    it.each([
      ['was paid by another try', { ...unpaid, paymentStatus: 'PAID' }],
      ['was cancelled', { ...unpaid, status: OrderStatus.CANCELLED }],
      ['moved to cash', order],
      ['could not be read', null],
    ])('sends nothing when the order %s', async (_why, found) => {
      orders.findForEmail.mockResolvedValue(found);

      await service.announcePaymentFailure('ord-1');
      await flush();

      expect(repository.record).not.toHaveBeenCalled();
    });

    it('never throws', async () => {
      orders.findForEmail.mockRejectedValue(new Error('boom'));

      await expect(service.announcePaymentFailure('ord-1')).resolves.toBeUndefined();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('announceRefund', () => {
    it('tells the owner of the order, on a row that names the refund', async () => {
      await service.announceRefund('ref-1');
      await flush();

      expect(orders.findForRefundEmail).toHaveBeenCalledWith('ref-1');
      expect(orders.findForEmail).not.toHaveBeenCalled();
      expect(repository.record).toHaveBeenCalledWith({
        userId: 'user-1',
        channel: 'EMAIL',
        templateId: 'order.money_returned',
        language: 'EN',
        recipient: 'aisha@example.com',
        referenceType: 'Refund',
        referenceId: 'ref-1',
      });
      const sent = email.send.mock.calls[0][0];
      expect(sent.subject).toBe('We have returned ৳1.00 for order BB-1');
      expect(sent.body).toContain('\nhttps://shop.example.com/en/account/orders/ord-1\n');
      expect(repository.markSent).toHaveBeenCalledWith('ntf-1');
    });

    it.each([
      ['has not gone back yet', { ...refunded, payments: [] }],
      ['does not exist', undefined],
      ['could not be read', null],
    ])('sends nothing when the money %s', async (_why, found) => {
      orders.findForRefundEmail.mockResolvedValue(found);

      await service.announceRefund('ref-1');
      await flush();

      expect(repository.record).not.toHaveBeenCalled();
      expect(email.send).not.toHaveBeenCalled();
    });

    it('sends nothing to an address its owner has not confirmed', async () => {
      repository.findEmailReader.mockResolvedValue(reader({ emailVerifiedAt: null }));

      await service.announceRefund('ref-1');
      await flush();

      expect(repository.record).not.toHaveBeenCalled();
    });

    it('never throws', async () => {
      orders.findForRefundEmail.mockRejectedValue(new Error('boom'));

      await expect(service.announceRefund('ref-1')).resolves.toBeUndefined();
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('retry', () => {
    it('reads a refund email by its refund, not as an order', async () => {
      const again = row({
        templateId: 'order.money_returned',
        referenceType: 'Refund',
        referenceId: 'ref-1',
      });

      await expect(service.retry(again)).resolves.toBe(true);
      expect(orders.findForRefundEmail).toHaveBeenCalledWith('ref-1');
      expect(orders.findForEmail).not.toHaveBeenCalled();
      expect(email.send.mock.calls[0][0].subject).toBe('We have returned ৳1.00 for order BB-1');
    });

    it('sends to the address and in the language it was recorded with', async () => {
      const recorded = row({ recipient: 'old@example.com', language: Language.BN, attempts: 1 });

      expect(await service.retry(recorded)).toBe(true);

      const sent = email.send.mock.calls[0][0];
      expect(sent.to).toBe('old@example.com');
      expect(sent.subject).toBe('আপনার অর্ডার BB-1 পেয়েছি');
      expect(repository.markSent).toHaveBeenCalledWith('ntf-1');
    });

    it('still sends when the account is gone, greeting nobody by name', async () => {
      expect(await service.retry(row({ userId: null }))).toBe(true);

      expect(repository.findEmailReader).not.toHaveBeenCalled();
      expect(email.send.mock.calls[0][0].body).toMatch(/^Hello,\n/);
    });

    it('counts the attempts already made', async () => {
      email.send.mockResolvedValue(false);

      expect(await service.retry(row({ attempts: 2 }))).toBe(false);
      expect(repository.markFailed).toHaveBeenCalledWith('ntf-1', 2, expect.any(String));
    });

    it.each([
      ['on the way', 'order.dispatched', OrderStatus.DELIVERED],
      ['confirmed', 'order.confirmed', OrderStatus.CANCELLED],
    ])('does not say it is %s once the order has moved on', async (_what, templateId, status) => {
      orders.findForEmail.mockResolvedValue({ ...order, status });

      expect(await service.retry(row({ templateId, attempts: 1 }))).toBe(false);

      expect(email.send).not.toHaveBeenCalled();
      expect(repository.markFailed).toHaveBeenCalledWith(
        'ntf-1',
        3,
        `Out of date: the order is ${status}`,
      );
    });

    it.each([
      ['a template this build does not know', row({ templateId: 'order.retired' })],
      ['a row about no order', row({ referenceId: null })],
    ])('gives up at once on %s', async (_what, recorded) => {
      expect(await service.retry(recorded)).toBe(false);
      expect(repository.markFailed).toHaveBeenCalledWith(
        'ntf-1',
        3,
        `Unknown email template ${recorded.templateId}`,
      );
      expect(email.send).not.toHaveBeenCalled();
    });

    it('never throws', async () => {
      repository.findEmailReader.mockRejectedValue(new Error('boom'));

      await expect(service.retry(row())).resolves.toBe(false);
    });
  });
});
