import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { category } from '../../../../test/fixtures';

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(
    async (options: { namespace?: string }) =>
      (key: string, values?: { name: string; page: number }) => {
        const words = values ? `${values.name}#${values.page}` : key;
        return `${options.namespace ?? 'root'}:${words}`;
      },
  ),
}));
vi.mock('../../../../lib/api/catalog', () => ({
  fetchTopCategories: vi.fn(async () => [category()]),
  listProducts: vi.fn(),
}));

const { default: ProductsPage, dynamic, generateMetadata } = await import('../page');

const props = (query: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale: 'en' }),
  searchParams: Promise.resolve(query),
});

describe('all products page', () => {
  it('shows the list the address asks for, over every category', async () => {
    const page = (await ProductsPage(props({ sort: 'price_asc', page: '2' }))) as ReactElement<
      Record<string, unknown>
    >;
    expect(page.props).toMatchObject({
      title: 'listing:allProducts',
      categories: [category()],
      list: { sort: 'price_asc', freshOnly: false, page: 2 },
    });
    expect(page.props.category).toBeUndefined();
  });

  it('keeps one address however the list is ordered or filtered', async () => {
    const metadata = await generateMetadata(props({ sort: 'price_desc', fresh: '1' }));
    expect(metadata.title).toBe('listing:allProducts · root:pdp.titleSuffix');
    expect(metadata.alternates).toEqual({
      canonical: '/en/products',
      languages: { bn: '/bn/products', en: '/en/products', 'x-default': '/bn/products' },
    });
  });

  it('gives each later page its own address and title', async () => {
    const metadata = await generateMetadata(props({ page: '2' }));
    expect(metadata.alternates?.canonical).toBe('/en/products?page=2');
    expect(metadata.title).toBe('root:listing:allProducts#2 · root:pdp.titleSuffix');
  });

  it('is rendered per request, never from what answered during the build', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});
