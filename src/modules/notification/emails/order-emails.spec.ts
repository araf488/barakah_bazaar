import {
  Language,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../../infra/prisma/prisma-client';
import type { OrderForEmail } from '../../order/order.repository';
import { renderEmail } from './email-renderer';
import {
  ORDER_EMAILS,
  ORDER_STATUS_EMAILS,
  OrderEmailTemplateId,
  isOrderEmail,
  isOutdated,
} from './order-emails';

const LINK = 'https://shop.example.com/en/account/orders/ord-1';
const REVIEW_LINK = 'https://shop.example.com/en/account/reviews';
const PAY_LINK = 'https://shop.example.com/en/checkout/pay/ord-1';

const item = (overrides: Record<string, unknown> = {}) => ({
  productNameEn: 'Ajwa Dates',
  productNameBn: 'আজওয়া খেজুর',
  variantNameEn: '500 g',
  quantity: 2,
  lineTotalPoysha: 240_000n,
  ...overrides,
});

const order = (overrides: Record<string, unknown> = {}): OrderForEmail =>
  ({
    id: 'ord-1',
    orderNumber: 'BB-20261230-000042',
    status: OrderStatus.PLACED,
    paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
    paymentStatus: PaymentStatus.PENDING,
    paymentHeldAt: null,
    userId: 'user-1',
    placedAt: new Date('2026-12-30T08:00:00.000Z'),
    deliveredAt: null,
    cancelledAt: null,
    events: [],
    payments: [],
    deliveryDate: null,
    deliverySlot: null,
    recipientName: 'Rahim Uddin',
    phone: '+8801712345678',
    addressLine: 'House 12, Road 5',
    area: null,
    upazila: 'Dhanmondi',
    district: 'Dhaka',
    postCode: '1209',
    customerNote: 'Ring twice',
    items: [item()],
    redemptions: [],
    subtotalPoysha: 240_000n,
    deliveryFeePoysha: 6_000n,
    discountPoysha: 0n,
    totalPoysha: 246_000n,
    ...overrides,
  }) as unknown as OrderForEmail;

const ONLINE = { paymentMethod: PaymentMethod.SSLCOMMERZ };
const PAID = { ...ONLINE, status: OrderStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID };

/** Half past one in the morning of the 3rd in Dhaka. */
const REFUND = {
  method: PaymentMethod.SSLCOMMERZ,
  amountPoysha: 246_000n,
  capturedAt: new Date('2027-01-02T19:30:00.000Z'),
};

const send = (
  templateId: OrderEmailTemplateId,
  overrides: Record<string, unknown> = {},
  language: Language = Language.EN,
  payableOnline = false,
) =>
  renderEmail(
    { to: 'aisha@example.com', language, fullName: 'Aisha Rahman' },
    ORDER_EMAILS[templateId](
      {
        order: order(overrides),
        orderLink: LINK,
        paymentLink: PAY_LINK,
        reviewLink: REVIEW_LINK,
        payableOnline,
      },
      language,
    ),
  );

describe('order emails', () => {
  describe('order received', () => {
    it('says everything about a cash order, in the order a reader needs it', () => {
      const message = send('order.placed');

      expect(message.subject).toBe('We have your order BB-20261230-000042');
      expect(message.body).toBe(
        'Hello Aisha,\n\n' +
          'Thank you for shopping at Barakah Bazaar. We will check your order and email you when it is confirmed.\n\n' +
          `See your order here:\n${LINK}\n\n` +
          'Order number: BB-20261230-000042\n' +
          'Placed on: 30 Dec 2026\n' +
          'Delivery time: No preferred time\n' +
          'Delivering to: Rahim Uddin, House 12, Road 5, Dhanmondi, Dhaka 1209\n' +
          'Payment: Cash on delivery\n\n' +
          'What you ordered\n' +
          '- Ajwa Dates, 2 × 500 g: ৳2,400.00\n\n' +
          'Items: ৳2,400.00\n' +
          'Delivery: ৳60.00\n' +
          'Total: ৳2,460.00\n\n' +
          'Barakah Bazaar, Dhaka, Bangladesh\nHalal. Wholesome. Home-delivered.\n' +
          'Automatic message. Answers are not read.\n',
      );
      expect(message.html).toContain(`href="${LINK}"`);
      expect(message.html).toContain('Ajwa Dates');
      expect(message.html).toContain('৳2,460.00');
    });

    it('says so in Bangla, with Bangla product names and digits', () => {
      const message = send('order.placed', {}, Language.BN);

      expect(message.subject).toBe('আপনার অর্ডার BB-20261230-000042 পেয়েছি');
      expect(message.body).toContain('- আজওয়া খেজুর, ২ × 500 g: ৳২,৪০০.০০');
      expect(message.body).toContain('ডেলিভারি চার্জ: ৳৬০.০০\nমোট: ৳২,৪৬০.০০');
      expect(message.body).toContain('পেমেন্ট: ক্যাশ অন ডেলিভারি');
    });

    it.each([PaymentStatus.PENDING, PaymentStatus.FAILED])(
      'asks for the money when an online order is %s',
      (paymentStatus) => {
        const message = send('order.placed', { ...ONLINE, paymentStatus });

        expect(message.subject).toBe('Order BB-20261230-000042 is waiting for your payment');
        expect(message.body).toContain(`Pay for this order here:\n${PAY_LINK}\n`);
        expect(message.html).toContain(`href="${PAY_LINK}"`);
        expect(message.body).toContain('If you have just paid, there is nothing more to do');
        expect(message.body).toContain('Payment: Online payment, not paid yet');
      },
    );

    it('asks in Bangla too', () => {
      expect(send('order.placed', ONLINE, Language.BN).subject).toBe(
        'অর্ডার BB-20261230-000042 আপনার পেমেন্টের অপেক্ষায়',
      );
    });

    it('does not ask for money already paid, when it goes out late', () => {
      const message = send('order.placed', PAID);

      expect(message.subject).toBe('We have your order BB-20261230-000042');
      expect(message.body).not.toContain('Pay for this order');
      expect(message.body).toContain('Payment: Paid online');
    });

    it('does not ask for money for an order that was cancelled in the meantime', () => {
      expect(send('order.placed', { ...ONLINE, status: OrderStatus.CANCELLED }).body).not.toContain(
        'Pay for this order',
      );
    });

    it('gives the delivery window when one was chosen', () => {
      const { body } = send('order.placed', {
        deliveryDate: new Date('2027-01-01T00:00:00.000Z'),
        deliverySlot: { startMinute: 600, endMinute: 720 },
      });

      expect(body).toMatch(/Delivery time: Fri,? 1 Jan, 10:00\sam/);
    });

    it('shows free delivery and a discount only when there are any', () => {
      const { body } = send('order.placed', { deliveryFeePoysha: 0n, discountPoysha: 20_000n });

      expect(body).toContain('Delivery: Free\nDiscount: −৳200.00\n');
      expect(send('order.placed').body).not.toContain('Discount');
    });

    it.each([
      [Language.EN, 'Promo code EID25: −৳200.00'],
      [Language.BN, 'প্রোমো কোড EID25: −৳২০০.০০'],
    ])('names the promo code the order used, in %s', (language, line) => {
      const redemptions = [{ promotion: { code: 'EID25' } }];
      const { body, html } = send(
        'order.placed',
        { discountPoysha: 20_000n, redemptions },
        language,
      );

      expect(body).toContain(`\n${line}\n`);
      expect(body).not.toMatch(/Discount|ছাড়/);
      expect(html).toContain('EID25');
    });

    it('cuts a very long basket short and says how much is left', () => {
      const items = Array.from({ length: 43 }, (_, n) =>
        item({ productNameEn: `Product ${n + 1}` }),
      );
      const { body, html } = send('order.placed', { items });

      expect(body).toContain('- Product 40,');
      expect(body).not.toContain('- Product 41,');
      expect(body).toContain('and 3 more on your order page');
      expect(html).toContain('and 3 more on your order page');
      // Gmail stops showing an email at about 102 KB.
      expect(Buffer.byteLength(html ?? '')).toBeLessThan(80_000);
    });

    it('leaves out the phone number and the note, which nobody needs repeated by email', () => {
      const { body, html } = send('order.placed');

      expect(`${body}${html ?? ''}`).not.toMatch(/8801712345678|Ring twice/);
    });
  });

  describe('order confirmed', () => {
    it('tells a cash customer how much to have ready', () => {
      const message = send('order.confirmed', { status: OrderStatus.CONFIRMED });

      expect(message.subject).toBe('Order BB-20261230-000042 is confirmed');
      expect(message.body).toContain('Please keep ৳2,460.00 in cash for when it arrives.');
    });

    it('tells a customer who paid that the money came', () => {
      const { body } = send('order.confirmed', PAID);

      expect(body).toContain('We have your payment and are getting your order ready.');
      expect(body).not.toContain('in cash');
      expect(body).toContain('- Ajwa Dates, 2 × 500 g: ৳2,400.00');
    });

    it.each([
      ['paid online', PAID],
      ['to be paid in cash, which cannot be paid online', { status: OrderStatus.CONFIRMED }],
    ])('carries no payment link when it is %s', (_how, overrides) => {
      expect(send('order.confirmed', overrides).body).not.toContain('/checkout/pay/');
    });

    it('does not promise packing while staff still check the payment', () => {
      const { body } = send('order.confirmed', { ...PAID, paymentHeldAt: new Date() });

      expect(body).toContain('A member of our team looks at it before we start packing.');
      expect(body).not.toContain('getting your order ready');
    });

    it('says each of those in Bangla', () => {
      const confirmed = (overrides: Record<string, unknown>): string =>
        send('order.confirmed', overrides, Language.BN).body;

      expect(confirmed({ status: OrderStatus.CONFIRMED })).toContain('নগদ ৳২,৪৬০.০০ সাথে রাখুন।');
      expect(confirmed(PAID)).toContain('আপনার পেমেন্ট পেয়েছি, অর্ডারটি প্রস্তুত করা হচ্ছে।');
      expect(confirmed({ ...PAID, paymentHeldAt: new Date() })).toContain('একজন এটি দেখে নেবেন।');
      expect(send('order.confirmed', PAID, Language.BN).subject).toBe(
        'অর্ডার BB-20261230-000042 নিশ্চিত হয়েছে',
      );
    });
  });

  describe('a cash order that can be paid online instead', () => {
    const CONFIRMED_CASH = { status: OrderStatus.CONFIRMED };

    it.each([
      ['order.placed', {}],
      ['order.confirmed', CONFIRMED_CASH],
    ] as const)('says so, with the way to do it, in %s', (templateId, overrides) => {
      const { body, html } = send(templateId, overrides, Language.EN, true);

      expect(body).toContain(
        'No cash at hand? You can pay online any time before the rider sets out. Then there is nothing to pay at the door.\n\n' +
          `Pay online here:\n${PAY_LINK}\n`,
      );
      expect(html).toContain(`href="${PAY_LINK}"`);
      expect(body).toContain(`See your order here:\n${LINK}\n`);
    });

    it('says so in Bangla', () => {
      const { body, html } = send('order.confirmed', CONFIRMED_CASH, Language.BN, true);

      expect(body).toContain('রাইডার বের হওয়ার আগে যেকোনো সময় অনলাইনে পরিশোধ করতে পারেন।');
      expect(body).toContain(`এখানে অনলাইনে পরিশোধ করুন:\n${PAY_LINK}\n`);
      expect(html).toContain('অনলাইনে পরিশোধ করুন');
    });

    it('has no such offer once the rider has set out', () => {
      expect(
        send('order.dispatched', { status: OrderStatus.DISPATCHED }, Language.EN, true).body,
      ).not.toContain(PAY_LINK);
    });
  });

  describe('payment received for an order already confirmed', () => {
    it('says that nothing is left to pay at the door', () => {
      const message = send('order.payment_received', PAID);

      expect(message.subject).toBe('We have your payment for order BB-20261230-000042');
      expect(message.body).toContain(
        'Thank you. You paid ৳2,460.00 online, so there is nothing to pay when your order arrives.',
      );
      expect(message.body).toContain('Payment: Paid online');
      expect(message.body).not.toContain(PAY_LINK);
    });

    it('says the same in Bangla', () => {
      const message = send('order.payment_received', PAID, Language.BN);

      expect(message.subject).toBe('অর্ডার BB-20261230-000042 এর পেমেন্ট পেয়েছি');
      expect(message.body).toContain('আপনি অনলাইনে ৳২,৪৬০.০০ পরিশোধ করেছেন');
    });

    it('says that staff look at a payment the provider warned about', () => {
      const { body } = send('order.payment_received', { ...PAID, paymentHeldAt: new Date() });

      expect(body).toContain('A member of our team looks at it before your order leaves.');
    });

    it.each([
      ['confirmed', { ...PAID }, false],
      ['on the way', { ...PAID, status: OrderStatus.DISPATCHED }, false],
      ['delivered', { ...PAID, status: OrderStatus.DELIVERED }, true],
      ['cancelled', { ...PAID, status: OrderStatus.CANCELLED }, true],
      ['paid in cash', { status: OrderStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID }, true],
      ['refunded', { ...PAID, paymentStatus: PaymentStatus.REFUNDED }, true],
    ])('knows whether it still helps when the order is %s', (_state, overrides, outdated) => {
      expect(isOutdated('order.payment_received', order(overrides))).toBe(outdated);
    });
  });

  describe('payment failed', () => {
    it('offers another try, says what happens to money taken, and names the promo code', () => {
      const message = send('order.payment_failed', {
        ...ONLINE,
        discountPoysha: 20_000n,
        redemptions: [{ promotion: { code: 'EID25' } }],
      });

      expect(message.subject).toBe('The payment for order BB-20261230-000042 did not go through');
      expect(message.body).toContain(`Try the payment again here:\n${PAY_LINK}\n`);
      expect(message.html).toContain(`href="${PAY_LINK}"`);
      expect(message.body).toContain('If any money was taken, we will find it');
      expect(message.body).toContain('Payment: Online payment, not paid yet');
      expect(message.body).toContain('Promo code EID25: −৳200.00');
    });

    it('says so in Bangla', () => {
      const message = send('order.payment_failed', ONLINE, Language.BN);

      expect(message.subject).toBe('অর্ডার BB-20261230-000042 এর পেমেন্ট সফল হয়নি');
      expect(message.body).toContain(`এখানে আবার পেমেন্ট করুন:\n${PAY_LINK}\n`);
    });
  });

  describe('order cancelled', () => {
    const SWEPT =
      'Cancelled automatically: the order was not confirmed in time and the stock was returned.';
    const cancelled = (
      event: { actorId: string | null; note: string | null },
      overrides: Record<string, unknown> = {},
    ) => ({
      status: OrderStatus.CANCELLED,
      cancelledAt: new Date('2026-12-30T19:00:00.000Z'),
      events: [{ toStatus: OrderStatus.CANCELLED, ...event }],
      ...overrides,
    });
    const BY_CUSTOMER = { actorId: null, note: null };
    const BY_STAFF = { actorId: 'staff-1', note: 'Looks like fraud' };
    const BY_SWEEP = { actorId: null, note: SWEPT };

    it('confirms a cancellation the customer asked for', () => {
      const { subject, body } = send('order.cancelled', cancelled(BY_CUSTOMER));

      expect(subject).toBe('Order BB-20261230-000042 was cancelled');
      expect(body).toContain(
        'We have cancelled your order, as you asked.\n\nThere is nothing to pay.\n',
      );
      expect(body).toContain(`See your order here:\n${LINK}\n`);
    });

    it('is sorry when staff cancelled it, and never repeats what they wrote', () => {
      const { body, html } = send('order.cancelled', cancelled(BY_STAFF));

      expect(body).toContain('Our team has cancelled your order. We are sorry for the trouble.');
      expect(`${body}${html ?? ''}`).not.toMatch(/fraud/);
    });

    it('never repeats the reason a customer typed either', () => {
      const { body } = send('order.cancelled', cancelled({ actorId: null, note: 'Too dear' }));

      expect(body).toContain('as you asked');
      expect(body).not.toContain('Too dear');
    });

    it('explains an online order nobody paid for in time', () => {
      const { body } = send('order.cancelled', cancelled(BY_SWEEP, ONLINE));

      expect(body).toContain('We did not receive your payment in time');
      expect(body).toContain('If any money was taken, we will find it and send it back.');
      expect(body).toContain('Payment: Online payment, not paid\n');
      expect(body).not.toMatch(/checkout\/pay|stock was returned/);
    });

    it('takes the blame for a cash order the shop did not confirm in time', () => {
      expect(send('order.cancelled', cancelled(BY_SWEEP)).body).toContain(
        'We could not confirm your order in time, so it was cancelled. We are sorry.',
      );
    });

    it('says the money is on its way back when the order was paid online', () => {
      const { body } = send('order.cancelled', {
        ...PAID,
        ...cancelled(BY_CUSTOMER),
      });

      expect(body).toContain(
        'We are sending your money back to the card or account you paid from.',
      );
      expect(body).not.toContain('nothing to pay');
    });

    it('says the money has gone back when a late email goes out after the refund', () => {
      const { body } = send('order.cancelled', {
        ...ONLINE,
        ...cancelled(BY_CUSTOMER),
        paymentStatus: PaymentStatus.REFUNDED,
      });

      expect(body).toContain('Your money has gone back to the card or account you paid from.');
      expect(body).toContain('Payment: Paid online, refunded');
    });

    it('promises nothing about cash staff had already taken', () => {
      const { body } = send(
        'order.cancelled',
        cancelled(BY_STAFF, { paymentStatus: PaymentStatus.PAID }),
      );

      expect(body).not.toMatch(/nothing to pay|money/);
    });

    it('gives the day it ended instead of where and when it would have gone', () => {
      const { body } = send('order.cancelled', cancelled(BY_CUSTOMER));

      expect(body).toContain('Cancelled on: 31 Dec 2026');
      expect(body).not.toMatch(/Delivery time|Delivering to|House 12/);
    });

    it('says each of those in Bangla', () => {
      const bangla = (overrides: Record<string, unknown>) =>
        send('order.cancelled', overrides, Language.BN);

      expect(bangla(cancelled(BY_CUSTOMER)).subject).toBe('অর্ডার BB-20261230-000042 বাতিল হয়েছে');
      expect(bangla(cancelled(BY_CUSTOMER)).body).toContain('আপনার কথামতো অর্ডারটি বাতিল করেছি।');
      expect(bangla(cancelled(BY_STAFF)).body).toContain('আমাদের টিম আপনার অর্ডারটি বাতিল করেছে।');
      expect(bangla(cancelled(BY_SWEEP, ONLINE)).body).toContain('সময়মতো পেমেন্ট পাইনি');
      expect(bangla(cancelled(BY_SWEEP)).body).toContain('সময়মতো নিশ্চিত করতে পারিনি');
      expect(bangla({ ...PAID, ...cancelled(BY_CUSTOMER) }).body).toContain(
        'আপনার টাকা ফেরত পাঠাচ্ছি',
      );
    });
  });

  describe('to a guest', () => {
    /** As the service sends them: no name, and one page for everything. */
    const sendToGuest = (
      templateId: OrderEmailTemplateId,
      overrides: Record<string, unknown> = {},
      language: Language = Language.EN,
    ) =>
      renderEmail(
        { to: 'guest@example.com', language, fullName: '' },
        ORDER_EMAILS[templateId](
          {
            order: order({ userId: null, ...overrides }),
            orderLink: 'https://shop.example.com/en/track-order?order=BB-1',
            paymentLink: 'https://shop.example.com/en/track-order?order=BB-1',
            reviewLink: null,
            payableOnline: false,
          },
          language,
        ),
      );

    it('says that we call before we pack', () => {
      expect(sendToGuest('order.placed').body).toContain(
        'We will call you on the phone number you gave us, and start packing once you have confirmed the order.',
      );
      expect(sendToGuest('order.placed', {}, Language.BN).body).toContain(
        'আপনার দেওয়া ফোন নম্বরে আমরা কল করব। কলে অর্ডারটি নিশ্চিত করলেই প্যাকিং শুরু হবে।',
      );
    });

    it.each(Object.keys(ORDER_EMAILS) as OrderEmailTemplateId[])(
      'never gives a home away in %s',
      (templateId) => {
        const { body } = sendToGuest(templateId, { payments: [REFUND] });

        expect(body).not.toContain('Rahim');
        expect(body).not.toContain('House 12');
        expect(body).not.toContain('Dhanmondi');
      },
    );

    it.each(['order.placed', 'order.payment_failed'] as const)(
      'does not offer cash on delivery in %s, which takes an account',
      (templateId) => {
        expect(send(templateId, ONLINE).body).toContain('choose cash on delivery');
        expect(sendToGuest(templateId, ONLINE).body).not.toContain('choose cash on delivery');
      },
    );

    it('links a delivered order to its page instead of asking for a review', () => {
      const { body } = sendToGuest('order.delivered', {
        status: OrderStatus.DELIVERED,
        deliveredAt: new Date('2026-12-31T08:00:00.000Z'),
      });

      expect(body).toContain('/track-order?order=BB-1');
      expect(body).not.toContain('review');
    });
  });

  describe('money returned', () => {
    const CANCELLED_AND_REFUNDED = {
      ...ONLINE,
      status: OrderStatus.CANCELLED,
      paymentStatus: PaymentStatus.REFUNDED,
      cancelledAt: new Date('2026-12-30T09:00:00.000Z'),
      payments: [REFUND],
    };
    const PART = { ...REFUND, amountPoysha: 50_000n };

    it('says how much went back, where to, and on which day', () => {
      const message = send('order.money_returned', CANCELLED_AND_REFUNDED);

      expect(message.subject).toBe('We have returned ৳2,460.00 for order BB-20261230-000042');
      expect(message.body).toContain(
        'We have sent ৳2,460.00 back to the card or account you paid from. It can take a few days to show there.\n\n' +
          `See your order here:\n${LINK}\n`,
      );
      expect(message.body).toContain(
        'Payment: Paid online, refunded\nMoney returned: ৳2,460.00\nReturned on: 3 Jan 2027\n',
      );
      expect(message.body).not.toContain('was not cancelled');
      expect(message.html).toContain('৳2,460.00');
    });

    it('gives the part that went back, and says a paid order goes ahead', () => {
      const message = send('order.money_returned', { ...PAID, payments: [PART] });

      expect(message.subject).toBe('We have returned ৳500.00 for order BB-20261230-000042');
      expect(message.html).toContain('Your refund');
      expect(message.html).not.toContain('your money');
      expect(message.body).toContain('Your order was not cancelled. It goes ahead as before.');
      expect(message.body).toContain('Payment: Paid online\nMoney returned: ৳500.00');
      expect(message.body).toContain('Total: ৳2,460.00');
    });

    it('says an order still waits when the money that went back did not pay for it', () => {
      expect(send('order.money_returned', { ...ONLINE, payments: [PART] }).body).toContain(
        'Your order was not cancelled. It is still waiting for your payment.',
      );
    });

    it.each([
      ['was delivered', { ...PAID, status: OrderStatus.DELIVERED }],
      ['was closed as refunded', { ...PAID, status: OrderStatus.REFUNDED }],
      ['got all of its money back', { ...PAID, paymentStatus: PaymentStatus.REFUNDED }],
    ])('promises no delivery when the order %s', (_why, overrides) => {
      const { body } = send('order.money_returned', { ...overrides, payments: [REFUND] });

      expect(body).not.toContain('was not cancelled');
    });

    it('names no card for cash handed back', () => {
      const { body } = send('order.money_returned', {
        status: OrderStatus.DELIVERED,
        paymentStatus: PaymentStatus.PAID,
        payments: [{ ...PART, method: PaymentMethod.CASH_ON_DELIVERY }],
      });

      expect(body).toContain('We have given back ৳500.00 of the cash you paid for this order.');
      expect(body).not.toContain('card or account');
    });

    it('goes by how the refund was paid, for an order that has since moved to cash', () => {
      const { body } = send('order.money_returned', { payments: [REFUND] });

      expect(body).toContain('back to the card or account you paid from');
      expect(body).toContain('Your order was not cancelled. It goes ahead as before.');
      expect(body).toContain('Payment: Cash on delivery');
    });

    it('says each of those in Bangla', () => {
      const online = send('order.money_returned', CANCELLED_AND_REFUNDED, Language.BN);
      expect(online.subject).toBe('অর্ডার BB-20261230-000042 এর ৳২,৪৬০.০০ ফেরত দিয়েছি');
      expect(online.body).toContain('সেখানে ৳২,৪৬০.০০ ফেরত পাঠিয়েছি।');
      expect(online.body).toContain('ফেরত দেওয়া টাকা: ৳২,৪৬০.০০\nফেরতের তারিখ: ৩ জানু, ২০২৭');

      const live = send('order.money_returned', { ...PAID, payments: [PART] }, Language.BN);
      expect(live.body).toContain('আপনার অর্ডার বাতিল হয়নি। এটি আগের মতোই চলছে।');

      const waiting = send('order.money_returned', { ...ONLINE, payments: [PART] }, Language.BN);
      expect(waiting.body).toContain('এটি এখনো আপনার পেমেন্টের অপেক্ষায় আছে।');

      const cash = [{ ...PART, method: PaymentMethod.CASH_ON_DELIVERY }];
      expect(send('order.money_returned', { payments: cash }, Language.BN).body).toContain(
        'নগদ দেওয়া টাকা থেকে ৳৫০০.০০ ফেরত দিয়েছি।',
      );
    });
  });

  describe('order on the way', () => {
    const DISPATCHED = { status: OrderStatus.DISPATCHED };

    it('tells a cash customer how much to have ready', () => {
      const message = send('order.dispatched', DISPATCHED);

      expect(message.subject).toBe('Order BB-20261230-000042 is on the way');
      expect(message.body).toContain(
        'A rider has your order and is on the way. Please have ৳2,460.00 in cash ready.\n',
      );
      expect(message.body).toContain(`See your order here:\n${LINK}\n`);
      expect(message.body).toContain('Delivery time: No preferred time');
    });

    it.each([
      ['online', { ...PAID, ...DISPATCHED }],
      ['in cash already', { ...DISPATCHED, paymentStatus: PaymentStatus.PAID }],
    ])('asks for no money when it was paid %s', (_how, overrides) => {
      const { body } = send('order.dispatched', overrides);

      expect(body).toContain('It is already paid, so there is nothing to pay at the door.');
      expect(body).not.toContain('cash ready');
    });

    it('says so in Bangla', () => {
      const cash = send('order.dispatched', DISPATCHED, Language.BN);

      expect(cash.subject).toBe('অর্ডার BB-20261230-000042 পথে আছে');
      expect(cash.body).toContain('দয়া করে নগদ ৳২,৪৬০.০০ হাতের কাছে রাখুন।');
      expect(send('order.dispatched', { ...PAID, ...DISPATCHED }, Language.BN).body).toContain(
        'দরজায় কিছু দিতে হবে না।',
      );
    });
  });

  describe('order delivered', () => {
    // 19:00 on the 30th in London is the 31st in Dhaka.
    const ARRIVED = {
      status: OrderStatus.DELIVERED,
      deliveredAt: new Date('2026-12-30T19:00:00.000Z'),
      deliveryDate: new Date('2026-12-30T00:00:00.000Z'),
      deliverySlot: { startMinute: 600, endMinute: 720 },
    };

    it('thanks the customer, asks for a review, and says which day it arrived', () => {
      const message = send('order.delivered', ARRIVED);

      expect(message.subject).toBe('Order BB-20261230-000042 was delivered');
      expect(message.body).toContain('Your order was handed over.');
      expect(message.body).toContain(`Write a review here:\n${REVIEW_LINK}\n`);
      expect(message.html).toContain(`href="${REVIEW_LINK}"`);
      expect(message.body).toContain('Delivered on: 31 Dec 2026');
      expect(message.body).toContain('Delivered to: Rahim Uddin, House 12');
      expect(message.body).not.toMatch(/Delivery time|Delivering to/);
      expect(message.body).toContain('- Ajwa Dates, 2 × 500 g: ৳2,400.00');
    });

    it('asks for no money', () => {
      expect(send('order.delivered', ARRIVED).body).not.toMatch(/in cash|checkout\/pay/);
    });

    it('says so in Bangla', () => {
      const message = send('order.delivered', ARRIVED, Language.BN);

      expect(message.subject).toBe('অর্ডার BB-20261230-000042 পৌঁছে গেছে');
      expect(message.body).toContain('এখানে রিভিউ লিখুন:');
      expect(message.body).toMatch(/\nপৌঁছেছে: ৩১/);
      expect(message.body).toContain('যেখানে পৌঁছেছে: Rahim Uddin');
    });
  });

  it.each([
    ['order.placed', ['PLACED']],
    ['order.confirmed', ['CONFIRMED', 'PICKING']],
    ['order.dispatched', ['DISPATCHED']],
    ['order.delivered', ['DELIVERED']],
    ['order.cancelled', ['CANCELLED']],
  ] as const)('%s is true only while the order is %s', (templateId, statuses) => {
    const stillTrue = Object.values(OrderStatus).filter(
      (status) => !isOutdated(templateId, order({ status })),
    );

    expect(stillTrue).toEqual(statuses);
  });

  it('says a payment failed only while the order can still be paid online', () => {
    const outdated = (overrides: Record<string, unknown>): boolean =>
      isOutdated('order.payment_failed', order(overrides));

    expect(outdated(ONLINE)).toBe(false);
    expect(outdated({ ...ONLINE, paymentStatus: PaymentStatus.FAILED })).toBe(false);
    expect(outdated(PAID)).toBe(true);
    expect(outdated({ ...ONLINE, status: OrderStatus.CANCELLED })).toBe(true);
    // Moved to cash on delivery since.
    expect(outdated({})).toBe(true);
  });

  it('says money went back only when it did, whatever the order is doing', () => {
    expect(isOutdated('order.money_returned', order())).toBe(true);
    for (const status of Object.values(OrderStatus)) {
      expect(isOutdated('order.money_returned', order({ status, payments: [REFUND] }))).toBe(false);
    }
  });

  it('leaves packing, and an order staff close as refunded, to SMS', () => {
    expect(ORDER_STATUS_EMAILS).toEqual({
      PLACED: 'order.placed',
      CONFIRMED: 'order.confirmed',
      PICKING: null,
      DISPATCHED: 'order.dispatched',
      DELIVERED: 'order.delivered',
      CANCELLED: 'order.cancelled',
      REFUNDED: null,
    });
  });

  it.each([
    ['order.placed', true],
    ['order.picking', false],
    ['toString', false],
  ])('knows whether %s is an email', (templateId, expected) => {
    expect(isOrderEmail(templateId)).toBe(expected);
  });
});
