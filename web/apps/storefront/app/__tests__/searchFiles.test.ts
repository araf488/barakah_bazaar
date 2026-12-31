import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { category } from '../../test/fixtures';

vi.mock('../../lib/api/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/catalog')>()),
  fetchAllProductSlugs: vi.fn(),
  fetchTopCategories: vi.fn(async () => []),
}));

const { fetchAllProductSlugs, fetchTopCategories } = await import('../../lib/api/catalog');
const { default: robots, dynamic: robotsDynamic } = await import('../robots');
const { default: sitemap, dynamic: sitemapDynamic } = await import('../sitemap');
const { default: manifest } = await import('../manifest');

beforeEach(() => {
  vi.stubEnv('WEB_PUBLIC_BASE_URL', 'https://shop.example.test');
  vi.stubEnv('WEB_INDEXABLE', 'true');
});
afterEach(() => vi.unstubAllEnvs());

describe('robots.txt', () => {
  it('opens the shop to search engines and points them at the sitemap', () => {
    expect(robots()).toEqual({
      rules: {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/bn/account', '/bn/checkout', '/en/account', '/en/checkout'],
      },
      sitemap: 'https://shop.example.test/sitemap.xml',
    });
  });

  it('does not tell strangers where the staff portal is', () => {
    expect(JSON.stringify(robots())).not.toContain('admin');
  });

  it('lets crawlers read an unlisted shop, where every page says noindex, with no sitemap', () => {
    vi.stubEnv('WEB_INDEXABLE', 'false');
    expect(robots()).toEqual({ rules: { userAgent: '*', allow: '/', disallow: '/api/' } });
  });

  it('is answered per request, since one build serves every environment', () => {
    expect([robotsDynamic, sitemapDynamic]).toEqual(['force-dynamic', 'force-dynamic']);
  });
});

describe('sitemap.xml', () => {
  const POLICIES = ['contact', 'refunds', 'terms', 'privacy'].flatMap((page) => [
    `https://shop.example.test/bn/${page}`,
    `https://shop.example.test/en/${page}`,
  ]);

  it('lists the home page and every product in both languages, each naming the other', async () => {
    vi.mocked(fetchAllProductSlugs).mockResolvedValue(['ajwa-dates']);

    const home = {
      bn: 'https://shop.example.test/bn',
      en: 'https://shop.example.test/en',
      'x-default': 'https://shop.example.test/bn',
    };
    const product = {
      bn: 'https://shop.example.test/bn/p/ajwa-dates',
      en: 'https://shop.example.test/en/p/ajwa-dates',
      'x-default': 'https://shop.example.test/bn/p/ajwa-dates',
    };
    const entries = await sitemap();
    expect([...entries.slice(0, 2), ...entries.slice(6, 8)]).toEqual([
      { url: 'https://shop.example.test/bn', alternates: { languages: home } },
      { url: 'https://shop.example.test/en', alternates: { languages: home } },
      { url: 'https://shop.example.test/bn/p/ajwa-dates', alternates: { languages: product } },
      { url: 'https://shop.example.test/en/p/ajwa-dates', alternates: { languages: product } },
    ]);
    expect(entries.slice(8).map((entry) => entry.url)).toEqual(POLICIES);
  });

  it('still lists the home page when the catalog is empty or unreachable', async () => {
    vi.mocked(fetchAllProductSlugs).mockResolvedValue([]);
    expect((await sitemap()).map((entry) => entry.url)).toEqual([
      'https://shop.example.test/bn',
      'https://shop.example.test/en',
      'https://shop.example.test/bn/products',
      'https://shop.example.test/en/products',
      'https://shop.example.test/bn/offers',
      'https://shop.example.test/en/offers',
      ...POLICIES,
    ]);
  });

  it('lists every product list, sub-categories included', async () => {
    vi.mocked(fetchAllProductSlugs).mockResolvedValue([]);
    vi.mocked(fetchTopCategories).mockResolvedValueOnce([
      category({ slug: 'dairy', children: [category({ slug: 'doi' })] }),
    ]);
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls.slice(2, 10)).toEqual([
      'https://shop.example.test/bn/products',
      'https://shop.example.test/en/products',
      'https://shop.example.test/bn/offers',
      'https://shop.example.test/en/offers',
      'https://shop.example.test/bn/c/dairy',
      'https://shop.example.test/en/c/dairy',
      'https://shop.example.test/bn/c/doi',
      'https://shop.example.test/en/c/doi',
    ]);
  });
});

describe('web manifest', () => {
  it('gives a phone the shop’s name, colours and icons, and opens the Bangla home page', () => {
    expect(manifest()).toMatchObject({
      name: 'বারাকাহ বাজার · Barakah Bazaar',
      short_name: 'বারাকাহ বাজার',
      lang: 'bn',
      start_url: '/bn',
      display: 'browser',
      background_color: '#faf8f2',
      theme_color: '#1a3d2b',
      icons: [
        { src: '/images/brand/icon-192.png', sizes: '192x192' },
        { src: '/images/brand/icon-512.png', sizes: '512x512' },
        { src: '/images/brand/icon-maskable-512.png', sizes: '512x512', purpose: 'maskable' },
      ],
    });
  });
});
