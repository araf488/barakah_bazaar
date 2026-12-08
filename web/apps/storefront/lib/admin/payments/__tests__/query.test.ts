import { describe, expect, it } from 'vitest';

import { isStuckClaim, ledgerHref, parseLedgerQuery, STUCK_CLAIMS } from '../query';

describe('parseLedgerQuery', () => {
  it('reads page, status and direction, dropping anything unknown', () => {
    expect(parseLedgerQuery({ page: '2', status: 'PENDING', direction: 'REFUND' })).toEqual({
      page: 2,
      status: 'PENDING',
      direction: 'REFUND',
    });
    expect(parseLedgerQuery({ page: 'x', status: 'paid', direction: 'up' })).toEqual({ page: 1 });
  });
});

describe('ledgerHref', () => {
  it('links the stuck-refund filter the payment runbook names', () => {
    expect(ledgerHref(STUCK_CLAIMS)).toBe('/admin/payments?status=PENDING&direction=REFUND');
  });

  it('is the bare path with nothing set', () => {
    expect(ledgerHref({ page: 1 })).toBe('/admin/payments');
  });
});

describe('isStuckClaim', () => {
  const row = { method: 'BKASH', direction: 'REFUND' as const, status: 'PENDING' as const };

  it('is a pending bKash refund', () => {
    expect(isStuckClaim(row)).toBe(true);
  });

  it('is not a cash refund, a charge, or a settled refund', () => {
    expect(isStuckClaim({ ...row, method: 'CASH_ON_DELIVERY' })).toBe(false);
    expect(isStuckClaim({ ...row, direction: 'CHARGE' })).toBe(false);
    expect(isStuckClaim({ ...row, status: 'CAPTURED' })).toBe(false);
  });
});
