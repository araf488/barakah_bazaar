import { describe, expect, it } from 'vitest';

import { FOLLOWED_CLAIMS, ledgerHref, parseLedgerQuery, STUCK_CLAIMS } from '../query';

describe('parseLedgerQuery', () => {
  it('reads page, status and direction, dropping anything unknown', () => {
    expect(parseLedgerQuery({ page: '2', status: 'PENDING', direction: 'REFUND' })).toEqual({
      page: 2,
      status: 'PENDING',
      direction: 'REFUND',
    });
    expect(
      parseLedgerQuery({ page: 'x', status: 'paid', direction: 'up', refundProgress: 'lost' }),
    ).toEqual({ page: 1 });
  });

  it('reads back both lists of unfinished refunds', () => {
    const read = (refundProgress: string) =>
      parseLedgerQuery({ status: 'PENDING', direction: 'REFUND', refundProgress });
    expect(read('NEEDS_CHECK')).toEqual(STUCK_CLAIMS);
    expect(read('ON_ITS_WAY')).toEqual(FOLLOWED_CLAIMS);
  });
});

describe('ledgerHref', () => {
  it('links the refunds to check apart from those on their way', () => {
    expect(ledgerHref(STUCK_CLAIMS)).toBe(
      '/admin/payments?status=PENDING&direction=REFUND&refundProgress=NEEDS_CHECK',
    );
    expect(ledgerHref(FOLLOWED_CLAIMS)).toBe(
      '/admin/payments?status=PENDING&direction=REFUND&refundProgress=ON_ITS_WAY',
    );
  });

  it('is the bare path with nothing set', () => {
    expect(ledgerHref({ page: 1 })).toBe('/admin/payments');
  });
});
