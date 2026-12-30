import { describe, expect, it } from 'vitest';

import { problemRows } from '../problems';

const ALL = {
  unconfirmed: 3,
  pickingTooLong: 1,
  dispatchedTooLong: 2,
  heldPayments: 2,
  unpaidOnline: 4,
  stuckRefunds: 1,
  failedMessages: 5,
};

describe('problemRows', () => {
  it('sends each problem to the page where it is handled', () => {
    expect(problemRows(ALL, 'OPS')).toEqual([
      { key: 'unconfirmed', count: 3, href: '/admin/orders?status=PLACED' },
      { key: 'heldPayments', count: 2, href: '/admin/orders?paymentHeld=true' },
      { key: 'pickingTooLong', count: 1, href: '/admin/orders?status=PICKING' },
      { key: 'dispatchedTooLong', count: 2, href: '/admin/orders?status=DISPATCHED' },
      { key: 'unpaidOnline', count: 4, href: '/admin/orders?status=PLACED' },
      {
        key: 'stuckRefunds',
        count: 1,
        href: '/admin/payments?status=PENDING&direction=REFUND&refundProgress=NEEDS_CHECK',
      },
      { key: 'failedMessages', count: 5, href: null },
    ]);
  });

  it('gives support no links, and nothing for the payment counts it is not sent', () => {
    const forSupport = {
      unconfirmed: 3,
      pickingTooLong: 1,
      dispatchedTooLong: 2,
      failedMessages: 5,
    };
    expect(problemRows(forSupport, 'SUPPORT')).toEqual([
      { key: 'unconfirmed', count: 3, href: null },
      { key: 'pickingTooLong', count: 1, href: null },
      { key: 'dispatchedTooLong', count: 2, href: null },
      { key: 'failedMessages', count: 5, href: null },
    ]);
  });

  it('leaves out what is at zero', () => {
    const none = { unconfirmed: 0, pickingTooLong: 0, dispatchedTooLong: 0, failedMessages: 0 };
    expect(problemRows(none, 'SUPER_ADMIN')).toEqual([]);
    expect(problemRows({ ...none, pickingTooLong: 1 }, 'SUPER_ADMIN')).toHaveLength(1);
  });
});
