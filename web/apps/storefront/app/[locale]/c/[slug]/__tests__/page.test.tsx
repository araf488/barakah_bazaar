import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { category } from '../../../../../test/fixtures';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));
vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(
    async () => (key: string, values?: { name: string }) =>
      values ? `${key}(${values.name})` : key,
  ),
}));
vi.mock('../../../../../lib/api/catalog', () => ({
  fetchTopCategories: vi.fn(async () => TREE),
  getCategoryBySlug: vi.fn(),
  listProducts: vi.fn(),
}));

const { default: CategoryPage, generateMetadata } = await import('../page');
const { getCategoryBySlug } = await import('../../../../../lib/api/catalog');
const { ListingView } = await import('../../../../../components/listing/ListingView');
const { JsonLd } = await import('../../../../../components/seo/JsonLd');

const DOI = category({ id: 'd', slug: 'doi', nameEn: 'Doi', nameBn: 'দই' });
const DAIRY = category({ id: 'a', slug: 'dairy', nameEn: 'Dairy', nameBn: 'দুধ', children: [DOI] });
const TREE = [DAIRY];

const props = (locale = 'en', query: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale, slug: 'doi' }),
  searchParams: Promise.resolve(query),
});

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const childrenOf = (node: ReactNode): AnyElement[] =>
  ([(node as AnyElement).props.children].flat() as ReactNode[]).filter(
    (child): child is AnyElement => isValidElement(child),
  );

describe('category page', () => {
  beforeEach(() => {
    vi.mocked(getCategoryBySlug)
      .mockReset()
      .mockResolvedValue({ ok: true, category: DOI, ancestors: [DAIRY] });
  });

  it('lists the category as the address asks, beneath the categories above it', async () => {
    const parts = childrenOf(await CategoryPage(props('en', { fresh: '1' })));
    const view = parts.find((part) => part.type === ListingView);

    expect(view?.props).toMatchObject({
      category: DOI,
      categories: TREE,
      list: { sort: 'newest', freshOnly: true, page: 1 },
    });
    const breadcrumb = view?.props.breadcrumb as ReactElement<{ links: { href: string }[] }>;
    expect(breadcrumb.props.links.map((link) => link.href)).toEqual(['/c/dairy']);
    const trail = JSON.stringify(parts.find((part) => part.type === JsonLd)?.props.data);
    expect(trail).toContain('/en/c/dairy');
    expect(trail).toContain('/en/c/doi');
  });

  it('answers 404 for a category that does not exist', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue({ ok: false, notFound: true });
    await expect(CategoryPage(props())).rejects.toBe(NOT_FOUND);
  });

  it('shows its error state, not a 404, when the catalog cannot be read', async () => {
    vi.mocked(getCategoryBySlug).mockResolvedValue({ ok: false, notFound: false });
    const page = (await CategoryPage(props())) as AnyElement;
    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('listing.error');
    await expect(generateMetadata(props())).resolves.toEqual({});
  });

  it('is named and pictured for the category in the reader’s language', async () => {
    const imageUrl = 'https://images.example.test/doi.webp';
    vi.mocked(getCategoryBySlug).mockResolvedValue({
      ok: true,
      category: { ...DOI, imageUrl },
      ancestors: [],
    });
    const metadata = await generateMetadata(props('bn', { sort: 'price_asc' }));

    expect(metadata.title).toBe('দই · pdp.titleSuffix');
    expect(metadata.description).toBe('categoryDescription(দই)');
    expect(metadata.alternates?.canonical).toBe('/bn/c/doi');
    expect(metadata.openGraph?.images).toEqual([{ url: imageUrl, alt: 'দই' }]);
  });

  it('shares the shop’s own card when the category has no picture', async () => {
    const metadata = await generateMetadata(props());
    expect(JSON.stringify(metadata.openGraph?.images)).toContain('/images/brand/share-en.jpg');
  });
});
