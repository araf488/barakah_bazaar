import { type BilingualText, pickLocalized, POYSHA_PER_TAKA } from '@barakah/ui';

import type { StorefrontLocale } from '../../i18n/messages';
import type { CategoryNode, ProductDetail, ProductVariant } from '../api/catalog';
import { pickDescription } from '../description';
import { homeFilterHref } from '../homeFilter';
import { productPath, ROUTES } from '../routes';
import { absoluteUrl } from '../site';
import { localizedPath } from './alternates';

// What search engines read to show a price, a rating or a trail in a result. Only what the page
// itself says: the API gives no stock level, so no offer claims to be in stock.

export type JsonLdNode = Record<string, unknown>;

const SCHEMA = 'https://schema.org';
const CURRENCY = 'BDT';
const BEST_RATING = 5;
const MINOR_DIGITS = 2;

/** The square mark search engines may show beside the shop's name. */
export const BRAND_LOGO_PATH = '/images/brand/icon-512.png';

/** The shop's name in both scripts, so a search for either finds it. */
export interface ShopNames {
  name: string;
  otherName: string;
}

const urlOf = (locale: StorefrontLocale, path: string): string =>
  absoluteUrl(localizedPath(locale, path));

/** `125000` poysha as `1250.00`, by whole numbers alone: money is never a fraction here. */
const takaAmount = (poysha: number): string => {
  const taka = Math.trunc(poysha / POYSHA_PER_TAKA);
  const rest = String(poysha % POYSHA_PER_TAKA).padStart(MINOR_DIGITS, '0');
  return `${taka}.${rest}`;
};

/** The shop itself and its website, for the home page. */
export const shopJsonLd = (locale: StorefrontLocale, names: ShopNames): JsonLdNode => {
  const shop = absoluteUrl('/#shop');
  const both = { name: names.name, alternateName: names.otherName };
  return {
    '@context': SCHEMA,
    '@graph': [
      {
        '@type': 'Organization',
        '@id': shop,
        ...both,
        url: absoluteUrl(ROUTES.home),
        logo: absoluteUrl(BRAND_LOGO_PATH),
      },
      {
        '@type': 'WebSite',
        '@id': absoluteUrl('/#website'),
        ...both,
        url: urlOf(locale, ROUTES.home),
        inLanguage: locale,
        publisher: { '@id': shop },
      },
    ],
  };
};

const offerFor = (variant: ProductVariant, locale: StorefrontLocale, url: string): JsonLdNode => ({
  '@type': 'Offer',
  name: pickLocalized(variant, locale).text,
  sku: variant.sku,
  price: takaAmount(variant.pricePoysha),
  priceCurrency: CURRENCY,
  url,
});

/** A rating nobody gave is left out, which is also what search engines require. */
const ratingOf = ({ rating }: ProductDetail): JsonLdNode =>
  rating.count > 0 && rating.average !== null
    ? {
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: rating.average,
          bestRating: BEST_RATING,
          reviewCount: rating.count,
        },
      }
    : {};

/** The main picture first, which is the one a result shows. */
const picturesOf = ({ images }: ProductDetail): string[] =>
  [...images]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    .map((image) => absoluteUrl(image.url));

export const productJsonLd = (product: ProductDetail, locale: StorefrontLocale): JsonLdNode => {
  const url = urlOf(locale, productPath(product.slug));
  const pictures = picturesOf(product);
  const description = pickDescription(product, locale)?.paragraphs.join(' ');
  return {
    '@context': SCHEMA,
    '@type': 'Product',
    name: pickLocalized(product, locale).text,
    url,
    ...(description ? { description } : {}),
    ...(pictures.length > 0 ? { image: pictures } : {}),
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
    offers: product.variants.map((variant) => offerFor(variant, locale, url)),
    ...ratingOf(product),
  };
};

interface Trail {
  homeLabel: string;
  category: CategoryNode | undefined;
  product: BilingualText & Pick<ProductDetail, 'slug'>;
}

/** The address behind the breadcrumb's category link: the home page showing that category. */
const categoryUrl = (locale: StorefrontLocale, slug: string): string => {
  const url = new URL(urlOf(locale, ROUTES.home));
  url.search = new URLSearchParams(homeFilterHref({ kind: 'category', slug }).query).toString();
  return url.href;
};

/** The same trail the page shows: home, the category when it is known, the product. */
export const breadcrumbJsonLd = (trail: Trail, locale: StorefrontLocale): JsonLdNode => {
  const { homeLabel, category, product } = trail;
  const crumbs = [
    { name: homeLabel, item: urlOf(locale, ROUTES.home) },
    ...(category
      ? [{ name: pickLocalized(category, locale).text, item: categoryUrl(locale, category.slug) }]
      : []),
    {
      name: pickLocalized(product, locale).text,
      item: urlOf(locale, productPath(product.slug)),
    },
  ];
  return {
    '@context': SCHEMA,
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      ...crumb,
    })),
  };
};
