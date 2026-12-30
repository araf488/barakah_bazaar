import { describe, expect, it } from 'vitest';

import { order } from '../../../test/checkout';
import {
  awaitsOnlinePayment,
  cashPayableOnline,
  isKnownMethod,
  isNavigableUrl,
  isOnlineMethod,
  owesCash,
  parsePaymentMethod,
  paymentWord,
  refundOnItsWay,
} from '../rules';

describe('parsePaymentMethod', () => {
  it('reads the online methods, and anything else as cash on delivery', () => {
    expect(parsePaymentMethod('SSLCOMMERZ')).toBe('SSLCOMMERZ');
    expect(parsePaymentMethod('BKASH')).toBe('BKASH');
    expect(parsePaymentMethod('CASH_ON_DELIVERY')).toBe('CASH_ON_DELIVERY');
    expect(parsePaymentMethod('NAGAD')).toBe('CASH_ON_DELIVERY');
    expect(parsePaymentMethod(null)).toBe('CASH_ON_DELIVERY');
  });
});

describe('the methods these pages know', () => {
  it('counts everything but cash as paid online', () => {
    expect(isOnlineMethod('SSLCOMMERZ')).toBe(true);
    expect(isOnlineMethod('BKASH')).toBe(true);
    expect(isOnlineMethod('CASH_ON_DELIVERY')).toBe(false);
  });

  it('knows cash and both online methods, and nothing else', () => {
    expect(isKnownMethod('CASH_ON_DELIVERY')).toBe(true);
    expect(isKnownMethod('SSLCOMMERZ')).toBe(true);
    expect(isKnownMethod('NAGAD' as never)).toBe(false);
  });
});

describe.each(['SSLCOMMERZ', 'BKASH'] as const)('an order paid by %s', (paymentMethod) => {
  it('waits for its payment while placed and unpaid', () => {
    expect(awaitsOnlinePayment(order({ paymentMethod }))).toBe(true);
    expect(awaitsOnlinePayment(order({ paymentMethod, paymentStatus: 'FAILED' }))).toBe(true);
  });

  it('no longer waits once paid, confirmed or cancelled', () => {
    expect(awaitsOnlinePayment(order({ paymentMethod, paymentStatus: 'PAID' }))).toBe(false);
    expect(awaitsOnlinePayment(order({ paymentMethod, status: 'CONFIRMED' }))).toBe(false);
    expect(awaitsOnlinePayment(order({ paymentMethod, status: 'CANCELLED' }))).toBe(false);
  });

  it('has a refund on its way, amount unknown, while cancelled and paid if the API gave no figure', () => {
    const cancelled = { paymentMethod, status: 'CANCELLED' } as const;
    expect(refundOnItsWay(order({ ...cancelled, paymentStatus: 'PAID' }))).toEqual({
      poysha: null,
      cancelled: true,
    });
    expect(paymentWord(order({ ...cancelled, paymentStatus: 'PAID' }))).toBe('REFUND_ON_ITS_WAY');
    expect(refundOnItsWay(order({ ...cancelled, paymentStatus: 'REFUNDED' }))).toBeNull();
    expect(refundOnItsWay(order({ ...cancelled, paymentStatus: 'PENDING' }))).toBeNull();
    expect(
      refundOnItsWay(order({ paymentMethod, status: 'CONFIRMED', paymentStatus: 'PAID' })),
    ).toBeNull();
  });

  it('believes the figure over the status: money that came in after the order was cancelled', () => {
    const late = { paymentMethod, status: 'CANCELLED', paymentStatus: 'PENDING' } as const;
    const waiting = order({ ...late, refundOnItsWayPoysha: 256000 });
    expect(refundOnItsWay(waiting)).toEqual({ poysha: 256000, cancelled: true });
    expect(paymentWord(waiting)).toBe('REFUND_ON_ITS_WAY');

    const none = order({ ...late, paymentStatus: 'PAID', refundOnItsWayPoysha: 0 });
    expect(refundOnItsWay(none)).toBeNull();
    expect(paymentWord(none)).toBe('PAID');
  });

  it('calls a delivered order refunded only when all of it goes back', () => {
    const delivered = { paymentMethod, status: 'DELIVERED', paymentStatus: 'PAID' } as const;
    const whole = order({ ...delivered, refundOnItsWayPoysha: 256000 });
    expect(refundOnItsWay(whole)).toEqual({ poysha: 256000, cancelled: false });
    expect(paymentWord(whole)).toBe('REFUND_ON_ITS_WAY');

    const part = order({ ...delivered, refundOnItsWayPoysha: 255999 });
    expect(refundOnItsWay(part)).toEqual({ poysha: 255999, cancelled: false });
    expect(paymentWord(part)).toBe('PAID');
  });

  it('still says a waiting order is unpaid while a payment that did not fit it goes back', () => {
    const placed = order({ paymentMethod, refundOnItsWayPoysha: 256000 });
    expect(refundOnItsWay(placed)).toEqual({ poysha: 256000, cancelled: false });
    expect(paymentWord(placed)).toBe('PENDING');
  });
});

describe('a cash order', () => {
  it('waits for no online payment and has no money to send back', () => {
    expect(awaitsOnlinePayment(order())).toBe(false);
    expect(refundOnItsWay(order({ status: 'CANCELLED', paymentStatus: 'PAID' }))).toBeNull();
  });

  it('that was moved from online shows the online money going back, and that cash is still due', () => {
    const moved = order({ refundOnItsWayPoysha: 256000 });
    expect(refundOnItsWay(moved)).toEqual({ poysha: 256000, cancelled: false });
    expect(paymentWord(moved)).toBe('PENDING');

    const cancelled = order({ status: 'CANCELLED', refundOnItsWayPoysha: 256000 });
    expect(refundOnItsWay(cancelled)).toEqual({ poysha: 256000, cancelled: true });
    expect(paymentWord(cancelled)).toBe('PENDING');
  });
});

describe('isNavigableUrl', () => {
  it('allows web addresses only', () => {
    expect(isNavigableUrl('https://sandbox.sslcommerz.com/EasyCheckOut/x')).toBe(true);
    expect(isNavigableUrl('http://127.0.0.1:3120/mock/pay')).toBe(true);
    expect(isNavigableUrl('javascript:alert(1)')).toBe(false);
    expect(isNavigableUrl('data:text/html,hi')).toBe(false);
    expect(isNavigableUrl('/relative')).toBe(false);
  });
});

describe('a cash order', () => {
  it.each(['PLACED', 'CONFIRMED', 'PICKING'] as const)(
    'may be paid online while it is %s',
    (status) => {
      expect(cashPayableOnline(order({ status }))).toBe(true);
      expect(owesCash(order({ status }))).toBe(true);
    },
  );

  it.each(['DISPATCHED', 'DELIVERED'] as const)('is for the rider alone once %s', (status) => {
    expect(cashPayableOnline(order({ status }))).toBe(false);
    expect(owesCash(order({ status }))).toBe(true);
  });

  it.each(['CANCELLED', 'REFUNDED'] as const)('owes nothing once %s', (status) => {
    expect(cashPayableOnline(order({ status }))).toBe(false);
    expect(owesCash(order({ status }))).toBe(false);
  });

  it('owes nothing once paid, and an online order never owes cash', () => {
    expect(cashPayableOnline(order({ paymentStatus: 'PAID' }))).toBe(false);
    expect(owesCash(order({ paymentStatus: 'PAID' }))).toBe(false);
    expect(cashPayableOnline(order({ paymentMethod: 'SSLCOMMERZ' }))).toBe(false);
    expect(owesCash(order({ paymentMethod: 'SSLCOMMERZ' }))).toBe(false);
  });
});
