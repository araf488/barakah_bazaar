import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock('../../guest/caller', () => ({ visitorCaller: vi.fn() }));
vi.mock('../api', () => ({ paymentsApi: { methods: vi.fn() } }));

const { getPaymentOffer, paymentChoiceFor } = await import('../methods');
const { visitorCaller } = await import('../../guest/caller');
const { paymentsApi } = await import('../api');

const CALLER = { deviceId: 'd', userAgent: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(visitorCaller).mockResolvedValue(CALLER);
});

const RANGE = { minPoysha: 1_000, maxPoysha: 50_000_000 };
const CASH_ONLY = { methods: ['CASH_ON_DELIVERY'], onlineRange: null };
const answer = (methods: string[], extra: object = {}) =>
  vi.mocked(paymentsApi.methods).mockResolvedValue({
    ok: true,
    data: { methods: methods as never, ...extra },
  });

describe('getPaymentOffer', () => {
  it('offers what the API lists, with the orders the online method takes', async () => {
    answer(['CASH_ON_DELIVERY', 'SSLCOMMERZ'], { onlineAmountRange: RANGE });
    await expect(getPaymentOffer()).resolves.toEqual({
      methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
      onlineRange: { minPoysha: 1_000, maxPoysha: 50_000_000 },
    });
  });

  it('passes on that paying online is a test for now', async () => {
    answer(['CASH_ON_DELIVERY', 'SSLCOMMERZ'], { onlineAmountRange: RANGE, testMode: true });
    await expect(getPaymentOffer()).resolves.toEqual({
      methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
      onlineRange: { minPoysha: 1_000, maxPoysha: 50_000_000 },
      testMode: true,
    });
  });

  it('has no range when the online method has no limits', async () => {
    answer(['CASH_ON_DELIVERY', 'BKASH']);
    await expect(getPaymentOffer()).resolves.toEqual({
      methods: ['CASH_ON_DELIVERY', 'BKASH'],
      onlineRange: null,
    });
  });

  it('leaves out a method these pages do not know, and never offers nothing', async () => {
    answer(['CASH_ON_DELIVERY', 'NAGAD']);
    await expect(getPaymentOffer()).resolves.toEqual(CASH_ONLY);

    answer(['NAGAD'], { onlineAmountRange: RANGE });
    await expect(getPaymentOffer()).resolves.toEqual(CASH_ONLY);

    answer([]);
    await expect(getPaymentOffer()).resolves.toEqual(CASH_ONLY);
  });

  it('falls back to cash alone when the API cannot say', async () => {
    vi.mocked(paymentsApi.methods).mockResolvedValue({ ok: false, status: 503, message: null });
    await expect(getPaymentOffer()).resolves.toEqual(CASH_ONLY);
  });

  it('asks for whoever is on the page, signed in or not', async () => {
    answer(['CASH_ON_DELIVERY']);
    await getPaymentOffer();
    expect(paymentsApi.methods).toHaveBeenCalledWith(CALLER);
  });
});

describe('paymentChoiceFor', () => {
  const OFFER = {
    methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'] as const,
    onlineRange: RANGE,
  };

  it.each([1_000, 256_000, 50_000_000])(
    'offers every method for an order of %i poysha',
    (total) => {
      expect(paymentChoiceFor(OFFER, total)).toEqual({
        methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
        outsideRange: null,
      });
    },
  );

  it.each([0, 999, 50_000_001])('offers cash alone for %i poysha, and says why', (total) => {
    expect(paymentChoiceFor(OFFER, total)).toEqual({
      methods: ['CASH_ON_DELIVERY'],
      outsideRange: { minPoysha: 1_000, maxPoysha: 50_000_000 },
    });
  });

  it('keeps the test mark only while online payment is offered for the order', () => {
    const offer = { ...OFFER, testMode: true };
    expect(paymentChoiceFor(offer, 256_000)).toEqual({
      methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
      outsideRange: null,
      testMode: true,
    });
    expect(paymentChoiceFor(offer, 999)).not.toHaveProperty('testMode');
  });

  it('gives no reason when the shop takes no online payment at all', () => {
    expect(
      paymentChoiceFor({ methods: ['CASH_ON_DELIVERY'], onlineRange: null }, 50_000_001),
    ).toEqual({ methods: ['CASH_ON_DELIVERY'], outsideRange: null });
  });
});
