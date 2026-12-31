import { describe, expect, it } from 'vitest';

import { guestErrorFor } from '../errors';
import { guestPaymentChoice } from '../rules';

const BOTH = {
  methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'] as const,
  onlineRange: { minPoysha: 1_000, maxPoysha: 50_000_000 },
};
const CASH = { methods: ['CASH_ON_DELIVERY'] as const, onlineRange: null };

describe('guestPaymentChoice', () => {
  it('offers everything up to exactly ৳3,000', () => {
    expect(guestPaymentChoice(BOTH, 300_000)).toEqual({
      methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
      outsideRange: null,
      cashTooLarge: false,
    });
  });

  it('keeps the test mark for a guest, who sees the same choice', () => {
    expect(guestPaymentChoice({ ...BOTH, testMode: true }, 300_001)).toMatchObject({
      methods: ['SSLCOMMERZ'],
      testMode: true,
    });
  });

  it('offers paying online alone one poysha above it', () => {
    expect(guestPaymentChoice(BOTH, 300_001)).toMatchObject({
      methods: ['SSLCOMMERZ'],
      cashTooLarge: true,
    });
  });

  it('offers nothing when it is too large for cash and there is no paying online', () => {
    expect(guestPaymentChoice(CASH, 300_001)).toMatchObject({ methods: [], cashTooLarge: true });
    expect(guestPaymentChoice(BOTH, 50_000_001)).toMatchObject({ methods: [], cashTooLarge: true });
  });

  it('keeps cash for an order too small to pay online, saying why', () => {
    expect(guestPaymentChoice(BOTH, 999)).toEqual({
      methods: ['CASH_ON_DELIVERY'],
      outsideRange: { minPoysha: 1_000, maxPoysha: 50_000_000 },
      cashTooLarge: false,
    });
  });
});

describe('guestErrorFor', () => {
  it.each([
    [409, 'Some prices have changed. Review them and try again.', 'totalChanged'],
    [
      409,
      'This phone number already has 2 cash orders on the way. Pay this one online, or wait until one arrives.',
      'tooManyCashOrders',
    ],
    [
      422,
      'Without an account, cash orders can be up to 3000.00 taka. Pay online, or sign in to order.',
      'cashTooLarge',
    ],
    [
      409,
      'Something in your basket is no longer sold. Review your basket and try again.',
      'itemGone',
    ],
    [400, 'Savar is not an upazila or thana of Bogura.', 'detailsRefused'],
    [422, 'Savar is not an upazila or thana of Bogura.', 'detailsRefused'],
    [429, null, 'tooFast'],
    [0, null, 'unavailable'],
    [500, null, 'failed'],
  ])('reads %i "%s" as %s', (status, message, key) => {
    expect(guestErrorFor(status, message)).toBe(key);
  });
});
