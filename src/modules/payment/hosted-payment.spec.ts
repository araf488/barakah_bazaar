import { OrderStatus, PaymentMethod, PaymentStatus } from '../../infra/prisma/prisma-client';
import {
  HOSTED_PAYMENTS,
  HOSTED_PAYMENT_METHODS,
  MISMATCH_REASONS,
  hostedMethodFor,
  hostedProfileOf,
  isHostedMethod,
  isInAmountRange,
  onlineInsteadOfCash,
} from './hosted-payment';

describe('hosted payments', () => {
  it('lists every payment method but cash on delivery', () => {
    const online = Object.values(PaymentMethod).filter((method) => method !== 'CASH_ON_DELIVERY');

    expect(new Set<string>(HOSTED_PAYMENT_METHODS)).toEqual(new Set<string>(online));
    expect(HOSTED_PAYMENT_METHODS).toContain('BKASH');
  });

  it.each([
    ['BKASH', true],
    ['SSLCOMMERZ', true],
    ['CASH_ON_DELIVERY', false],
  ] as const)('says whether %s is paid on a provider page: %s', (method, expected) => {
    expect(isHostedMethod(method)).toBe(expected);
  });

  it.each([
    ['bkash', 'BKASH'],
    ['noop', null],
    ['sslcommerz', 'SSLCOMMERZ'],
  ] as const)('takes, under the %s provider, the method %s', (provider, method) => {
    expect(hostedMethodFor(provider)).toBe(method);
  });

  it.each([
    ['SSLCOMMERZ', 999n, false],
    ['SSLCOMMERZ', 1_000n, true],
    ['SSLCOMMERZ', 50_000_000n, true],
    ['SSLCOMMERZ', 50_000_001n, false],
    ['BKASH', 1n, true],
  ] as const)('says whether %s takes %s poysha: %s', (method, total, expected) => {
    expect(isInAmountRange(method, total)).toBe(expected);
  });

  describe('paying a cash order online instead', () => {
    const cash = {
      status: OrderStatus.PLACED,
      paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      paymentStatus: PaymentStatus.PENDING,
      totalPoysha: 250_000n,
    };

    it.each([
      ['PLACED', 'SSLCOMMERZ'],
      ['CONFIRMED', 'SSLCOMMERZ'],
      ['PICKING', 'SSLCOMMERZ'],
      ['DISPATCHED', null],
      ['DELIVERED', null],
      ['CANCELLED', null],
      ['REFUNDED', null],
    ] as const)('is offered while it is %s as: %s', (status, method) => {
      expect(onlineInsteadOfCash({ ...cash, status }, 'sslcommerz')).toBe(method);
    });

    it.each([
      ['nothing online is on', cash, 'noop'],
      ['it is paid', { ...cash, paymentStatus: PaymentStatus.PAID }, 'sslcommerz'],
      ['it is an online order', { ...cash, paymentMethod: PaymentMethod.SSLCOMMERZ }, 'sslcommerz'],
      ['the provider does not take the amount', { ...cash, totalPoysha: 999n }, 'sslcommerz'],
    ] as const)('is not offered when %s', (_why, order, provider) => {
      expect(onlineInsteadOfCash(order, provider)).toBeNull();
    });
  });

  it('keeps the words and the callback route bKash payments have always had', () => {
    expect(HOSTED_PAYMENTS.BKASH).toEqual({
      callbackRoute: 'payments/bkash/callback',
      notifyRoute: null,
      paysAfterClosing: false,
      amountRange: null,
      paidNote: 'Paid by bKash.',
      abandonedReason: 'bKash never completed this payment.',
      mismatchReason: 'bKash completed a different amount or order.',
    });
  });

  it('describes SSLCommerz, with its notification route and the range it takes', () => {
    expect(HOSTED_PAYMENTS.SSLCOMMERZ).toEqual({
      callbackRoute: 'payments/sslcommerz/callback',
      notifyRoute: 'payments/sslcommerz/ipn',
      paysAfterClosing: true,
      amountRange: { minPoysha: 1_000n, maxPoysha: 50_000_000n },
      paidNote: 'Paid online through SSLCommerz.',
      abandonedReason: 'SSLCommerz never completed this payment.',
      mismatchReason: 'SSLCommerz completed a different amount or order.',
    });
  });

  it('lists the mismatch reason of every method, since the capture query looks for them all', () => {
    expect(new Set(MISMATCH_REASONS)).toEqual(
      new Set([
        'bKash completed a different amount or order.',
        'SSLCommerz completed a different amount or order.',
      ]),
    );
  });

  it('finds the profile of an online method and refuses cash, which has none', () => {
    expect(hostedProfileOf('SSLCOMMERZ')).toBe(HOSTED_PAYMENTS.SSLCOMMERZ);
    expect(() => hostedProfileOf('CASH_ON_DELIVERY')).toThrow(
      "CASH_ON_DELIVERY is not paid on a provider's page",
    );
  });
});
