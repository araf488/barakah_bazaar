import { describe, expect, it } from 'vitest';

import { canCollectCash, moveBlock, ORDER_TRANSITIONS, poyshaToTaka, takaToPoysha } from '../rules';

describe('ORDER_TRANSITIONS', () => {
  it('mirrors the API’s state machine', () => {
    expect(ORDER_TRANSITIONS).toEqual({
      PLACED: ['CONFIRMED', 'CANCELLED'],
      CONFIRMED: ['PICKING', 'CANCELLED'],
      PICKING: ['DISPATCHED', 'CANCELLED'],
      DISPATCHED: ['DELIVERED', 'REFUNDED'],
      DELIVERED: ['REFUNDED'],
      CANCELLED: [],
      REFUNDED: [],
    });
  });
});

describe('moveBlock', () => {
  const placed = {
    status: 'PLACED' as const,
    paymentMethod: 'BKASH' as const,
    paymentStatus: 'PENDING' as const,
    paymentHeld: false,
  };

  it('blocks confirming an unpaid online order', () => {
    expect(moveBlock(placed, 'CONFIRMED')).toBe('unpaidOnline');
    expect(moveBlock({ ...placed, paymentMethod: 'SSLCOMMERZ' }, 'CONFIRMED')).toBe('unpaidOnline');
  });

  it('blocks sending out a cash order whose online payment came in while it was packed', () => {
    const packing = {
      ...placed,
      status: 'PICKING' as const,
      paymentStatus: 'PAID' as const,
      paymentHeld: true,
    };
    expect(moveBlock(packing, 'DISPATCHED')).toBe('paymentHeld');
    expect(moveBlock(packing, 'CANCELLED')).toBeNull();
    expect(moveBlock({ ...packing, paymentHeld: false }, 'DISPATCHED')).toBeNull();
  });

  it('blocks picking until the payment is approved, and nothing else', () => {
    const held = {
      ...placed,
      status: 'CONFIRMED' as const,
      paymentStatus: 'PAID' as const,
      paymentHeld: true,
    };
    expect(moveBlock(held, 'PICKING')).toBe('paymentHeld');
    expect(moveBlock(held, 'CANCELLED')).toBeNull();
    expect(moveBlock({ ...held, paymentHeld: false }, 'PICKING')).toBeNull();
  });

  it('lets a paid bKash order, a cash order, or cancelling through', () => {
    expect(moveBlock({ ...placed, paymentStatus: 'PAID' }, 'CONFIRMED')).toBeNull();
    expect(moveBlock({ ...placed, paymentMethod: 'CASH_ON_DELIVERY' }, 'CONFIRMED')).toBeNull();
    expect(moveBlock(placed, 'CANCELLED')).toBeNull();
  });
});

describe('canCollectCash', () => {
  const order = {
    status: 'DISPATCHED' as const,
    paymentMethod: 'CASH_ON_DELIVERY' as const,
    paymentStatus: 'PENDING' as const,
  };

  it('allows cash on a cash order that is out or delivered and still owes money', () => {
    expect(canCollectCash(order, 100)).toBe(true);
    expect(canCollectCash({ ...order, status: 'DELIVERED' }, 100)).toBe(true);
  });

  it('refuses before dispatch, on a bKash order, or once nothing is owed', () => {
    expect(canCollectCash({ ...order, status: 'PICKING' }, 100)).toBe(false);
    expect(canCollectCash({ ...order, paymentMethod: 'BKASH' }, 100)).toBe(false);
    expect(canCollectCash(order, 0)).toBe(false);
  });
});

describe('taka and poysha', () => {
  it.each([
    ['1250', 125000],
    ['1250.5', 125050],
    ['0.01', 1],
    [' 99.99 ', 9999],
  ])('reads %j as %i poysha', (taka, poysha) => {
    expect(takaToPoysha(taka)).toBe(poysha);
  });

  it.each(['', '-5', '1,250', '12.345', 'abc', '12345678'])('refuses %j', (taka) => {
    expect(takaToPoysha(taka)).toBeNull();
  });

  it('writes poysha back as taka with two decimals', () => {
    expect(poyshaToTaka(125050)).toBe('1250.50');
  });
});
