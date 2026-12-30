import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { category } from '../../../test/fixtures';

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));
vi.mock('../../../lib/api/catalog', () => ({ fetchTopCategories: vi.fn() }));
vi.mock('../../../lib/payments/shopOffer', () => ({
  fetchTakesOnlinePayment: vi.fn(async () => true),
}));

const { default: HomePage, generateMetadata } = await import('../page');
const { setRequestLocale } = await import('next-intl/server');
const { fetchTopCategories } = await import('../../../lib/api/catalog');
const { JsonLd } = await import('../../../components/seo/JsonLd');
const { Hero } = await import('../../../components/home/Hero');
const { CategoryTiles } = await import('../../../components/home/CategoryTiles');
const { NewArrivals } = await import('../../../components/home/NewArrivals');
const { DeliveryFacts } = await import('../../../components/home/DeliveryFacts');
const { PromoPanels } = await import('../../../components/home/PromoPanels');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;

const CATEGORIES = [category()];

const render = async (query: Record<string, string>) =>
  (await HomePage({
    params: Promise.resolve({ locale: 'en' }),
    searchParams: Promise.resolve(query),
  })) as AnyElement;

const sections = (fragment: AnyElement): AnyElement[] =>
  (
    ([] as ReactNode[]).concat(fragment.props.children).filter(isValidElement) as AnyElement[]
  ).filter((el) => el.type !== JsonLd);

describe('home page', () => {
  beforeEach(() => {
    vi.mocked(fetchTopCategories).mockClear().mockResolvedValue(CATEGORIES);
    vi.mocked(setRequestLocale).mockClear();
  });

  it('lays out hero, categories, new arrivals, delivery facts and promotions, in that order', async () => {
    expect(sections(await render({})).map((el) => el.type)).toEqual([
      Hero,
      CategoryTiles,
      NewArrivals,
      DeliveryFacts,
      PromoPanels,
    ]);
  });

  it('tells search engines what the shop is called, in both scripts', async () => {
    const page = await render({});
    const facts = ([] as ReactNode[])
      .concat(page.props.children)
      .find((el) => isValidElement(el) && el.type === JsonLd) as AnyElement;

    expect(facts.props.data).toMatchObject({
      '@graph': [
        {
          '@type': 'Organization',
          name: 't:pdp.titleSuffix',
          alternateName: 't:metadata.otherName',
        },
        { '@type': 'WebSite', inLanguage: 'en' },
      ],
    });
  });

  it('has one address, whatever filter the visitor chose', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'en' }) })).resolves.toEqual({
      alternates: { canonical: '/en', languages: { bn: '/bn', en: '/en', 'x-default': '/bn' } },
    });
  });

  it('feeds the loaded categories to both the tiles and the filter chips', async () => {
    const [, tiles, arrivals] = sections(await render({}));
    expect(tiles?.props.categories).toBe(CATEGORIES);
    expect(arrivals?.props.categories).toBe(CATEGORIES);
  });

  it('tells the delivery facts whether the shop takes online payment', async () => {
    const [, , , facts] = sections(await render({}));
    expect(facts?.props.takesOnline).toBe(true);
  });

  it('applies the filter named in the query string', async () => {
    const [, , arrivals] = sections(await render({ category: 'dates' }));
    expect(arrivals?.props.filter).toEqual({ kind: 'category', slug: 'dates' });
  });

  it('renders in the route locale', async () => {
    await render({});
    expect(setRequestLocale).toHaveBeenCalledWith('en');
  });
});
