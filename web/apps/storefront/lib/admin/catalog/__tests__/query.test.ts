import { describe, expect, it } from 'vitest';

import { CATALOG_PATHS, parseProductQuery, productPath, productsHref } from '../query';

const CATEGORY = '0b9c1f2e-3a4d-4e5f-8a6b-7c8d9e0f1a2b';

describe('parseProductQuery', () => {
  it('is page 1 with no filters when nothing is given', () => {
    expect(parseProductQuery(undefined)).toEqual({ page: 1 });
    expect(parseProductQuery({})).toEqual({ page: 1 });
  });

  it('reads the page, status, category and search', () => {
    expect(
      parseProductQuery({ page: '3', status: 'DRAFT', categoryId: CATEGORY, search: ' ajwa ' }),
    ).toEqual({ page: 3, status: 'DRAFT', categoryId: CATEGORY, search: 'ajwa' });
  });

  it.each(['0', '1', '-2', 'abc', ''])('falls back to page 1 for %j', (page) => {
    expect(parseProductQuery({ page })).toEqual({ page: 1 });
  });

  it('reads the whole-number start of a page', () => {
    expect(parseProductQuery({ page: '2.7' }).page).toBe(2);
  });

  it('leaves out a status that is not one of the four', () => {
    expect(parseProductQuery({ status: 'BOGUS' })).toEqual({ page: 1 });
    expect(parseProductQuery({ status: 'published' })).toEqual({ page: 1 });
  });

  it('leaves out a category that is not a UUID', () => {
    expect(parseProductQuery({ categoryId: 'cat-1' })).toEqual({ page: 1 });
  });

  it('cuts a search to 80 characters', () => {
    expect(parseProductQuery({ search: 'x'.repeat(100) }).search).toBe('x'.repeat(80));
  });

  it('takes the first of a repeated parameter', () => {
    expect(parseProductQuery({ status: ['INACTIVE', 'DRAFT'], page: ['4', '5'] })).toEqual({
      page: 4,
      status: 'INACTIVE',
    });
  });
});

describe('productsHref', () => {
  it('is the bare list for the first page with no filters', () => {
    expect(productsHref({ page: 1 })).toBe('/admin/catalog');
  });

  it('adds page only after the first', () => {
    expect(productsHref({ page: 2 })).toBe('/admin/catalog?page=2');
  });

  it('writes the filters in a fixed order and encodes the search', () => {
    expect(
      productsHref({ page: 3, status: 'SCHEDULED', categoryId: CATEGORY, search: 'ajwa dates' }),
    ).toBe(`/admin/catalog?status=SCHEDULED&categoryId=${CATEGORY}&search=ajwa+dates&page=3`);
  });

  it('skips empty and undefined filters', () => {
    expect(productsHref({ page: 1, status: undefined, search: '' })).toBe('/admin/catalog');
  });
});

describe('paths', () => {
  it('names the catalog pages', () => {
    expect(CATALOG_PATHS).toEqual({
      products: '/admin/catalog',
      newProduct: '/admin/catalog/new',
      categories: '/admin/catalog/categories',
      import: '/admin/catalog/import',
    });
  });

  it('encodes a product id in its path', () => {
    expect(productPath('p-1')).toBe('/admin/catalog/p-1');
    expect(productPath('a/b c')).toBe('/admin/catalog/a%2Fb%20c');
  });
});
