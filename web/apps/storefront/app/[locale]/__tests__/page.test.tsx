import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { category, page, product } from '../../../test/fixtures';

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));
vi.mock('../../../lib/api/catalog', () => ({ fetchTopCategories: vi.fn(), listProducts: vi.fn() }));
vi.mock('../../../lib/cart/getCart', () => ({ getCart: vi.fn(async () => ({ lines: [] })) }));
vi.mock('../../../lib/cart/actions', () => ({
  quickAddAction: vi.fn(),
  setQuantityAction: vi.fn(),
}));
vi.mock('../../../lib/promotions/announced', () => ({
  fetchAnnouncedPromotions: vi.fn(async () => [{ code: 'EID25' }]),
}));
vi.mock('../../../lib/payments/shopOffer', () => ({
  fetchTakesOnlinePayment: vi.fn(async () => true),
}));

const { default: HomePage, generateMetadata } = await import('../page');
const { setRequestLocale } = await import('next-intl/server');
const { fetchTopCategories, listProducts } = await import('../../../lib/api/catalog');
const { JsonLd } = await import('../../../components/seo/JsonLd');
const { Hero } = await import('../../../components/home/Hero');
const { CategoryShelf } = await import('../../../components/home/CategoryShelf');
const { CategoryTiles } = await import('../../../components/home/CategoryTiles');
const { NewArrivals } = await import('../../../components/home/NewArrivals');
const { OffersShelf } = await import('../../../components/home/OffersShelf');
const { DeliveryFacts } = await import('../../../components/home/DeliveryFacts');
const { PromoPanels } = await import('../../../components/home/PromoPanels');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;

const CATEGORIES = ['dates', 'doi', 'fruit'].map((slug) => category({ id: `c-${slug}`, slug }));
const PRODUCTS = { ok: true as const, page: page([product()]) };

const render = async () =>
  (await HomePage({ params: Promise.resolve({ locale: 'en' }) })) as AnyElement;

const sections = (fragment: AnyElement): AnyElement[] =>
  (
    ([fragment.props.children] as ReactNode[][]).flat(2).filter(isValidElement) as AnyElement[]
  ).filter((el) => el.type !== JsonLd);

describe('home page', () => {
  beforeEach(() => {
    vi.mocked(fetchTopCategories).mockClear().mockResolvedValue(CATEGORIES);
    vi.mocked(listProducts).mockClear().mockResolvedValue(PRODUCTS);
    vi.mocked(setRequestLocale).mockClear();
  });

  it('puts products right after the categories, and the panels between the shelves', async () => {
    expect(sections(await render()).map((el) => el.type)).toEqual([
      Hero,
      CategoryTiles,
      OffersShelf,
      NewArrivals,
      CategoryShelf,
      CategoryShelf,
      PromoPanels,
      CategoryShelf,
      DeliveryFacts,
    ]);
  });

  it('tells search engines what the shop is called, in both scripts', async () => {
    const page = await render();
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

  it('names its one address in each language', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'en' }) })).resolves.toEqual({
      alternates: { canonical: '/en', languages: { bn: '/bn', en: '/en', 'x-default': '/bn' } },
    });
  });

  it('shows the eight newest products and a shelf for each category', async () => {
    const [, tiles, , arrivals, ...rest] = sections(await render());
    const shelves = rest.filter((el) => el.type === CategoryShelf);

    expect(listProducts).toHaveBeenCalledWith({ limit: 8 });
    expect(tiles?.props.categories).toBe(CATEGORIES);
    expect(arrivals?.props.result).toBe(PRODUCTS);
    expect(shelves.map((el) => (el.props.shelf as { category: unknown }).category)).toEqual(
      CATEGORIES,
    );
  });

  it('shows what is on offer, and leaves the products out when they cannot be read', async () => {
    const [, , offers] = sections(await render());
    expect(listProducts).toHaveBeenCalledWith({ limit: 5, onOffer: true });
    expect(offers?.props).toMatchObject({
      items: PRODUCTS.page.items,
      promotions: [{ code: 'EID25' }],
    });

    vi.mocked(listProducts).mockResolvedValue({ ok: false });
    expect(sections(await render())[2]?.props.items).toEqual([]);
  });

  it('tells the delivery facts whether the shop takes online payment', async () => {
    const facts = sections(await render()).at(-1);
    expect(facts?.type).toBe(DeliveryFacts);
    expect(facts?.props.takesOnline).toBe(true);
  });

  it('renders in the route locale', async () => {
    await render();
    expect(setRequestLocale).toHaveBeenCalledWith('en');
  });
});
