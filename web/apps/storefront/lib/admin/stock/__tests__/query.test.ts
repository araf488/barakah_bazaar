import { describe, expect, it } from 'vitest';

import {
  parseProductStockQuery,
  parseReceiveQuery,
  parseStockQuery,
  productStockHref,
  productStockPath,
  receiveHref,
  stockHref,
} from '../query';

const HUB = '0b9c1f2e-3a4d-4e5f-8a6b-7c8d9e0f1a2b';

describe('parseStockQuery', () => {
  it('reads every filter', () => {
    expect(parseStockQuery({ show: 'low', hub: HUB, search: ' ajwa ', page: '3' })).toEqual({
      page: 3,
      show: 'low',
      hub: HUB,
      search: 'ajwa',
    });
  });

  it.each(['out', 'low', 'expiring'])('takes %s as a filter', (show) => {
    expect(parseStockQuery({ show }).show).toBe(show);
  });

  it('leaves out what it cannot read', () => {
    expect(parseStockQuery({ show: 'OUT', hub: 'gulshan', search: '  ', page: 'x' })).toEqual({
      page: 1,
    });
    expect(parseStockQuery(undefined)).toEqual({ page: 1 });
  });

  it.each(['0', '-2', '1', ''])('starts at page 1 for %j', (page) => {
    expect(parseStockQuery({ page }).page).toBe(1);
  });

  it('takes the first of a repeated value and cuts a long search at 80', () => {
    expect(parseStockQuery({ search: ['a', 'b'] }).search).toBe('a');
    expect(parseStockQuery({ search: 'x'.repeat(90) }).search).toHaveLength(80);
  });
});

describe('stockHref', () => {
  it('writes only what is set', () => {
    expect(stockHref({ page: 1 })).toBe('/admin/stock');
    expect(stockHref({ page: 2, show: 'out', hub: HUB, search: 'ajwa dates' })).toBe(
      `/admin/stock?show=out&hub=${HUB}&search=ajwa+dates&page=2`,
    );
  });
});

describe('a product’s page', () => {
  it('reads which batches and which pages are shown', () => {
    expect(parseProductStockQuery({ batches: 'empty', batchPage: '2', historyPage: '4' })).toEqual({
      batches: 'empty',
      batchPage: 2,
      historyPage: 4,
    });
  });

  it('starts with the batches on the shelf, both lists at page 1', () => {
    const start = { batches: 'live', batchPage: 1, historyPage: 1 };
    expect(parseProductStockQuery(undefined)).toEqual(start);
    expect(parseProductStockQuery({ batches: 'all', batchPage: '0' })).toEqual(start);
  });

  it('writes its address, with the section to scroll to', () => {
    expect(productStockPath('p/1')).toBe('/admin/stock/p%2F1');
    expect(productStockHref('p1', { batches: 'live', batchPage: 1, historyPage: 1 })).toBe(
      '/admin/stock/p1',
    );
    expect(
      productStockHref('p1', { batches: 'empty', batchPage: 2, historyPage: 3 }, 'history'),
    ).toBe('/admin/stock/p1?batches=empty&batchPage=2&historyPage=3#history');
    expect(
      productStockHref('p1', { batches: 'live', batchPage: 1, historyPage: 1 }, 'batches'),
    ).toBe('/admin/stock/p1#batches');
  });
});

describe('the delivery form', () => {
  it('reads a product and pack, or a search', () => {
    expect(parseReceiveQuery({ product: ' p1 ', pack: 'v1' })).toEqual({
      product: 'p1',
      pack: 'v1',
    });
    expect(parseReceiveQuery({ search: ' ajwa ' })).toEqual({ search: 'ajwa' });
    expect(parseReceiveQuery({ search: 'x'.repeat(90) }).search).toHaveLength(80);
    expect(parseReceiveQuery(undefined)).toEqual({});
  });

  it('writes its address', () => {
    expect(receiveHref({})).toBe('/admin/stock/receive');
    expect(receiveHref({ product: 'p1', pack: 'v1' })).toBe(
      '/admin/stock/receive?product=p1&pack=v1',
    );
    expect(receiveHref({ search: 'ajwa dates' })).toBe('/admin/stock/receive?search=ajwa+dates');
  });
});
