import { screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { product } from '../../../test/fixtures';
import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/api/catalog', () => ({ listProducts: vi.fn() }));
vi.mock('../../../lib/cart/getCart', () => ({ getCart: vi.fn(async () => ({ lines: [] })) }));
vi.mock('../../../lib/cart/actions', () => ({
  quickAddAction: vi.fn(),
  setQuantityAction: vi.fn(),
}));

const { ListingResults, ListingResultView } = await import('../ListingResults');
const { listProducts } = await import('../../../lib/api/catalog');

const START = { sort: 'newest', freshOnly: false, page: 1 } as const;
type Props = Parameters<typeof ListingResultView>[0];

const loaded = (count: number, meta: { page: number; totalItems: number }) => ({
  ok: true as const,
  page: {
    items: Array.from({ length: count }, (_, index) =>
      product({ id: `p${index}`, slug: `p${index}` }),
    ),
    meta: {
      page: meta.page,
      limit: 24,
      totalItems: meta.totalItems,
      totalPages: Math.ceil(meta.totalItems / 24),
      hasNextPage: meta.page * 24 < meta.totalItems,
    },
  },
});

const show = (props: Partial<Props>, locale: 'en' | 'bn' = 'en') =>
  renderWithIntl(
    <ListingResultView
      path="/products"
      list={START}
      result={loaded(0, { page: 1, totalItems: 0 })}
      cartLines={new Map()}
      {...props}
    />,
    locale,
  );

describe('ListingResultView', () => {
  it('lists the products and says which of how many', () => {
    show({ result: loaded(24, { page: 1, totalItems: 30 }) });
    expect(screen.getAllByRole('listitem')).toHaveLength(24);
    expect(screen.getByText('Showing 1 to 24 of 30 products')).toBeInTheDocument();
  });

  it('counts in Bengali digits on a Bangla page', () => {
    show({ result: loaded(6, { page: 2, totalItems: 30 }), list: { ...START, page: 2 } }, 'bn');
    expect(screen.getByText('৩০টি পণ্যের মধ্যে ২৫ থেকে ৩০')).toBeInTheDocument();
    expect(screen.getByText('২ পৃষ্ঠার ২ নম্বর')).toBeInTheDocument();
  });

  it('leads to the pages on either side, keeping order and filter', () => {
    const list = { sort: 'price_asc', freshOnly: true, page: 2 } as const;
    show({ list, result: loaded(24, { page: 2, totalItems: 60 }) });
    const pages = within(screen.getByRole('navigation', { name: 'Pages' }));
    expect(pages.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/en/products?sort=price_asc&fresh=1',
    );
    expect(pages.getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/en/products?sort=price_asc&fresh=1&page=3',
    );
    expect(pages.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('shows no page links when everything fits on one page', () => {
    show({ result: loaded(3, { page: 1, totalItems: 3 }) });
    expect(screen.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument();
  });

  it.each<[string, Partial<Props>, string, string, string]>([
    [
      'past the last page',
      { list: { ...START, page: 9 }, result: loaded(0, { page: 9, totalItems: 30 }) },
      'There are no more products after the last page.',
      'Go to the first page',
      '/en/products',
    ],
    [
      'a search that found nothing',
      { path: '/search', list: { ...START, sort: 'relevance', term: 'xyz' } },
      'No products match “xyz”. Try a shorter word or another spelling.',
      'See all products',
      '/en/products',
    ],
    [
      'fresh-only with nothing fresh',
      { path: '/c/dates', list: { sort: 'price_asc', freshOnly: true, page: 1 } },
      'No fresh items here right now.',
      'Show everything here',
      '/en/c/dates?sort=price_asc',
    ],
    [
      'nothing reduced',
      {
        path: '/offers',
        list: { sort: 'newest', freshOnly: false, page: 1, offersOnly: true as const },
      },
      'Nothing is reduced right now.',
      'See all products',
      '/en/products',
    ],
    [
      'an empty category',
      { path: '/c/dates' },
      'Nothing in this category yet.',
      'See all products',
      '/en/products',
    ],
  ])('offers the way out of %s', (_, props, message, action, href) => {
    show(props);
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', href);
  });

  it('has nowhere to send a visitor when the shop itself is empty', () => {
    show({});
    expect(
      screen.getByText('No products are listed yet. Please check back soon.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('says so when products could not be loaded, and offers the same page again', () => {
    show({ result: { ok: false }, list: { ...START, page: 2 } });
    const alert = within(screen.getByRole('alert'));
    expect(
      alert.getByText('Products could not be loaded right now. Please try again in a moment.'),
    ).toBeInTheDocument();
    expect(alert.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/en/products?page=2',
    );
  });
});

describe('ListingResults', () => {
  it('asks for the page of the category in the chosen order', async () => {
    const result = loaded(1, { page: 1, totalItems: 1 });
    vi.mocked(listProducts).mockResolvedValue(result);

    const element = (await ListingResults({
      path: '/c/doi',
      list: { sort: 'price_desc', freshOnly: false, page: 2 },
      categorySlug: 'doi',
    })) as ReactElement<Props>;

    expect(listProducts).toHaveBeenCalledExactlyOnceWith({
      limit: 24,
      sort: 'price_desc',
      page: 2,
      categorySlug: 'doi',
    });
    expect(element.props.result).toBe(result);
  });
});
