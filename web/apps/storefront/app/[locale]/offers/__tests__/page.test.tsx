import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { announcedPromotion, category } from '../../../../test/fixtures';

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(
    async (options: { namespace?: string }) => (key: string) =>
      `${options.namespace ?? 'root'}:${key}`,
  ),
}));
vi.mock('../../../../lib/api/catalog', () => ({
  fetchTopCategories: vi.fn(async () => [category()]),
  listProducts: vi.fn(),
}));
vi.mock('../../../../lib/promotions/announced', () => ({
  fetchAnnouncedPromotions: vi.fn(async () => [announcedPromotion()]),
}));

const { default: OffersPage, dynamic, generateMetadata } = await import('../page');

const props = (query: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale: 'en' }),
  searchParams: Promise.resolve(query),
});

describe('offers page', () => {
  it('lists only reduced products, under the codes anyone may use', async () => {
    const page = (await OffersPage(props({ sort: 'price_asc', page: '2' }))) as ReactElement<{
      title: string;
      list: unknown;
      children: ReactElement<{ promotions: unknown }>;
    }>;

    expect(page.props.title).toBe('offers:title');
    expect(page.props.list).toEqual({
      sort: 'price_asc',
      freshOnly: false,
      page: 2,
      offersOnly: true,
    });
    expect(page.props.children.props.promotions).toEqual([announcedPromotion()]);
  });

  it('keeps one address however the list is ordered', async () => {
    const metadata = await generateMetadata(props({ sort: 'price_desc' }));
    expect(metadata.title).toBe('offers:title · root:pdp.titleSuffix');
    expect(metadata.alternates).toEqual({
      canonical: '/en/offers',
      languages: { bn: '/bn/offers', en: '/en/offers', 'x-default': '/bn/offers' },
    });
  });

  it('is rendered per request, never from what answered during the build', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});
