import { describe, expect, it } from 'vitest';

import { orderDetailPath, ordersHref, parseOrderQuery } from '../query';

describe('parseOrderQuery', () => {
  it('reads page, status and search', () => {
    expect(parseOrderQuery({ page: '3', status: 'PICKING', search: ' Rahim ' })).toEqual({
      page: 3,
      status: 'PICKING',
      search: 'Rahim',
    });
  });

  it('falls back on anything unreadable', () => {
    expect(parseOrderQuery({ page: '-2', status: 'LOST', search: '' })).toEqual({ page: 1 });
    expect(parseOrderQuery(undefined)).toEqual({ page: 1 });
  });

  it('reads the payments to check, and nothing but "true" as asking for them', () => {
    expect(parseOrderQuery({ paymentHeld: 'true' })).toEqual({ page: 1, paymentHeld: true });
    expect(parseOrderQuery({ paymentHeld: 'false' })).toEqual({ page: 1 });
  });

  it('keeps a search within the API’s 64 characters', () => {
    expect(parseOrderQuery({ search: 'x'.repeat(80) }).search).toHaveLength(64);
  });
});

describe('ordersHref', () => {
  it('leaves page 1 and empty filters out', () => {
    expect(ordersHref({ page: 1 })).toBe('/admin/orders');
    expect(ordersHref({ page: 1, status: undefined, search: undefined })).toBe('/admin/orders');
  });

  it('carries every filter that is set', () => {
    expect(ordersHref({ page: 2, status: 'PLACED', search: 'BB 1' })).toBe(
      '/admin/orders?status=PLACED&search=BB+1&page=2',
    );
    expect(ordersHref({ page: 2, paymentHeld: true })).toBe(
      '/admin/orders?paymentHeld=true&page=2',
    );
  });
});

describe('orderDetailPath', () => {
  it('encodes the id', () => {
    expect(orderDetailPath('a/b')).toBe('/admin/orders/a%2Fb');
  });
});
