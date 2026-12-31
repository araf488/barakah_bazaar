import { describe, expect, it } from 'vitest';

import {
  canonicalListingPath,
  listingHref,
  parseListing,
  parseSearch,
  searchHref,
  parseOffers,
  toListingFilter,
} from '../listing';

const START = { sort: 'newest', freshOnly: false, page: 1 } as const;

describe('parseListing', () => {
  it('starts at the newest products, first page, nothing filtered', () => {
    expect(parseListing({})).toEqual(START);
  });

  it('reads order, fresh-only and page from the address', () => {
    expect(parseListing({ sort: 'price_desc', fresh: '1', page: '3' })).toEqual({
      sort: 'price_desc',
      freshOnly: true,
      page: 3,
    });
  });

  it.each([
    { sort: 'name_asc' },
    { sort: 'relevance' },
    { sort: 'price_asc; drop table' },
    { fresh: 'yes' },
    { page: '0' },
    { page: '-2' },
    { page: '1.5' },
    { page: 'two' },
    { page: '501' },
    { page: '1e15' },
  ])('ignores %o', (search) => {
    expect(parseListing(search)).toEqual(START);
  });

  it('takes the first of a repeated value', () => {
    expect(parseListing({ sort: ['price_asc', 'price_desc'] }).sort).toBe('price_asc');
  });
});

describe('listingHref', () => {
  it('leaves the defaults out, so an address stays short', () => {
    expect(listingHref('/products', START)).toEqual({ pathname: '/products', query: {} });
  });

  it('reads back as the same list', () => {
    const list = { sort: 'price_asc', freshOnly: true, page: 2 } as const;
    const { query } = listingHref('/c/doi', list);
    expect(query).toEqual({ sort: 'price_asc', fresh: '1', page: '2' });
    expect(parseListing(query)).toEqual(list);
  });
});

describe('parseSearch', () => {
  const FOUND = { sort: 'relevance', freshOnly: false, page: 1, term: 'ajwa dates' } as const;

  it('starts at the best match', () => {
    expect(parseSearch({ q: '  ajwa dates ' })).toEqual(FOUND);
    expect(parseSearch({ q: 'ajwa dates', sort: 'newest' })).toEqual(FOUND);
  });

  it.each([undefined, '', '   ', 'a'])('has nothing to search for in %o', (q) => {
    expect(parseSearch({ q })).toBeNull();
  });

  it('cuts words longer than the API takes', () => {
    expect(parseSearch({ q: 'x'.repeat(300) })?.term).toHaveLength(120);
  });

  it('keeps the words in every address of the same search', () => {
    expect(listingHref('/search', FOUND)).toEqual(searchHref('ajwa dates '));
    const { query } = listingHref('/search', { ...FOUND, sort: 'price_asc', page: 2 });
    expect(query).toEqual({ q: 'ajwa dates', sort: 'price_asc', page: '2' });
    expect(parseSearch(query)).toEqual({ ...FOUND, sort: 'price_asc', page: 2 });
  });

  it('asks the API for the words', () => {
    expect(toListingFilter(FOUND)).toEqual({
      limit: 24,
      sort: 'relevance',
      page: 1,
      search: 'ajwa dates',
    });
  });
});

describe('parseOffers', () => {
  it('asks the API for reduced products, and leaves that out of the query', () => {
    const list = parseOffers({ sort: 'price_asc' });

    expect(toListingFilter(list)).toEqual({
      limit: 24,
      sort: 'price_asc',
      page: 1,
      onOffer: true,
    });
    expect(listingHref('/offers', list)).toEqual({
      pathname: '/offers',
      query: { sort: 'price_asc' },
    });
  });
});

describe('canonicalListingPath', () => {
  it('keeps the page number and drops order and filter', () => {
    expect(
      canonicalListingPath('/products', { ...START, sort: 'price_asc', freshOnly: true }),
    ).toBe('/products');
    expect(canonicalListingPath('/c/doi', { ...START, page: 2 })).toBe('/c/doi?page=2');
  });
});

describe('toListingFilter', () => {
  it('asks for 24 products of every category', () => {
    expect(toListingFilter(START)).toEqual({ limit: 24, sort: 'newest', page: 1 });
  });

  it('adds the category and fresh-only when chosen', () => {
    expect(toListingFilter({ sort: 'price_asc', freshOnly: true, page: 2 }, 'doi')).toEqual({
      limit: 24,
      sort: 'price_asc',
      page: 2,
      perishableOnly: true,
      categorySlug: 'doi',
    });
  });
});
