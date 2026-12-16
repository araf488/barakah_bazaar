import { describe, expect, it } from 'vitest';

import { PROMOTION_PATHS, parsePromotionPage, promotionPath, promotionsHref } from '../query';

describe('parsePromotionPage', () => {
  it('is page 1 when nothing is given', () => {
    expect(parsePromotionPage(undefined)).toBe(1);
    expect(parsePromotionPage({})).toBe(1);
  });

  it('reads the page', () => {
    expect(parsePromotionPage({ page: '3' })).toBe(3);
  });

  it.each(['0', '1', '-2', 'abc', ''])('falls back to page 1 for %j', (page) => {
    expect(parsePromotionPage({ page })).toBe(1);
  });

  it('reads the whole-number start of a page', () => {
    expect(parsePromotionPage({ page: '2.7' })).toBe(2);
  });

  it('takes the first of a repeated parameter', () => {
    expect(parsePromotionPage({ page: ['4', '5'] })).toBe(4);
  });
});

describe('promotionsHref', () => {
  it('is the bare list for the first page', () => {
    expect(promotionsHref(1)).toBe('/admin/promotions');
  });

  it('adds page only after the first', () => {
    expect(promotionsHref(2)).toBe('/admin/promotions?page=2');
  });
});

describe('paths', () => {
  it('names the promotion pages', () => {
    expect(PROMOTION_PATHS).toEqual({
      list: '/admin/promotions',
      create: '/admin/promotions/new',
    });
  });

  it('encodes a promotion id in its path', () => {
    expect(promotionPath('p-1')).toBe('/admin/promotions/p-1');
    expect(promotionPath('a/b c')).toBe('/admin/promotions/a%2Fb%20c');
  });
});
