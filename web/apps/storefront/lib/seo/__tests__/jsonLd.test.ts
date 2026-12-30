import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { category } from '../../../test/fixtures';
import { productDetail, variant } from '../../../test/productDetail';
import { breadcrumbJsonLd, productJsonLd, shopJsonLd } from '../jsonLd';

beforeEach(() => vi.stubEnv('WEB_PUBLIC_BASE_URL', 'https://shop.example.test'));
afterEach(() => vi.unstubAllEnvs());

describe('shopJsonLd', () => {
  it('names the shop in both scripts and ties the website to it', () => {
    const names = { name: 'বারাকাহ বাজার', otherName: 'Barakah Bazaar' };

    expect(shopJsonLd('bn', names)).toEqual({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': 'https://shop.example.test/#shop',
          name: 'বারাকাহ বাজার',
          alternateName: 'Barakah Bazaar',
          url: 'https://shop.example.test/',
          logo: 'https://shop.example.test/images/brand/icon-512.png',
        },
        {
          '@type': 'WebSite',
          '@id': 'https://shop.example.test/#website',
          name: 'বারাকাহ বাজার',
          alternateName: 'Barakah Bazaar',
          url: 'https://shop.example.test/bn',
          inLanguage: 'bn',
          publisher: { '@id': 'https://shop.example.test/#shop' },
        },
      ],
    });
  });
});

describe('productJsonLd', () => {
  it('states what the page states: name, pictures with the main one first, and each price', () => {
    expect(productJsonLd(productDetail(), 'en')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Ajwa Dates',
      url: 'https://shop.example.test/en/p/ajwa-dates',
      description: 'Soft Ajwa dates from Madinah. Store in a cool, dry place.',
      image: ['https://cdn.example.test/ajwa-1.jpg', 'https://cdn.example.test/ajwa-2.jpg'],
      offers: [
        {
          '@type': 'Offer',
          name: 'Ajwa Dates 250g',
          sku: 'AJWA-250',
          price: '650.00',
          priceCurrency: 'BDT',
          url: 'https://shop.example.test/en/p/ajwa-dates',
        },
        {
          '@type': 'Offer',
          name: 'Ajwa Dates 500g',
          sku: 'AJWA-500',
          price: '1250.00',
          priceCurrency: 'BDT',
          url: 'https://shop.example.test/en/p/ajwa-dates',
        },
      ],
    });
  });

  it('speaks Bangla on the Bangla page', () => {
    const data = productJsonLd(productDetail(), 'bn');
    expect(data.name).toBe('আজওয়া খেজুর');
    expect(data.url).toBe('https://shop.example.test/bn/p/ajwa-dates');
  });

  it.each([
    [5, '0.05'],
    [99, '0.99'],
    [4850, '48.50'],
    [100000000, '1000000.00'],
  ])('writes %i poysha as %s', (pricePoysha, price) => {
    const data = productJsonLd(productDetail({ variants: [variant({ pricePoysha })] }), 'en');
    expect(data.offers).toEqual([expect.objectContaining({ price })]);
  });

  it('adds the brand and the rating once there are any', () => {
    const data = productJsonLd(
      productDetail({ brand: 'Sultan', rating: { average: 4.5, count: 12 } }),
      'en',
    );
    expect(data.brand).toEqual({ '@type': 'Brand', name: 'Sultan' });
    expect(data.aggregateRating).toEqual({
      '@type': 'AggregateRating',
      ratingValue: 4.5,
      bestRating: 5,
      reviewCount: 12,
    });
  });

  it('claims no rating, picture, description or stock it does not know of', () => {
    const data = productJsonLd(
      productDetail({ images: [], descriptionEn: null, descriptionBn: null }),
      'en',
    );
    ['aggregateRating', 'image', 'description', 'brand'].forEach((key) =>
      expect(data).not.toHaveProperty(key),
    );
    expect(JSON.stringify(data)).not.toContain('availability');
  });

  it('completes the address of a picture shipped with the site', () => {
    const images = [{ url: '/images/products/dates.webp', altText: null, isPrimary: true }];
    expect(productJsonLd(productDetail({ images }), 'en').image).toEqual([
      'https://shop.example.test/images/products/dates.webp',
    ]);
  });
});

describe('breadcrumbJsonLd', () => {
  const trail = { homeLabel: 'Home', product: productDetail() };

  it('follows the trail on the page: home, category, product', () => {
    expect(breadcrumbJsonLd({ ...trail, category: category() }, 'en')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://shop.example.test/en',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Dates',
          item: 'https://shop.example.test/en?category=dates',
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Ajwa Dates',
          item: 'https://shop.example.test/en/p/ajwa-dates',
        },
      ],
    });
  });

  it('leaves out a category that is not in the tree, as the page does', () => {
    const { itemListElement } = breadcrumbJsonLd({ ...trail, category: undefined }, 'bn');
    expect(itemListElement).toEqual([
      expect.objectContaining({ position: 1, item: 'https://shop.example.test/bn' }),
      expect.objectContaining({ position: 2, name: 'আজওয়া খেজুর' }),
    ]);
  });
});
