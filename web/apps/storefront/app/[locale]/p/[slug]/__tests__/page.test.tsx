import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { category } from '../../../../../test/fixtures';
import { productDetail } from '../../../../../test/productDetail';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));
vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));
vi.mock('../../../../../lib/api/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../lib/api/catalog')>()),
  getProductBySlug: vi.fn(),
  fetchTopCategories: vi.fn(),
}));

vi.mock('../../../../../lib/delivery/rates', () => ({
  fetchDeliveryRates: vi.fn(async () => RATES),
}));
vi.mock('../../../../../lib/wishlist/getWishlist', () => ({
  isProductSaved: vi.fn(async (slug: string) => slug === 'ajwa-dates'),
}));
vi.mock('../../../../../lib/wishlist/actions', () => ({}));
vi.mock('../../../../../lib/payments/shopOffer', () => ({
  fetchTakesOnlinePayment: vi.fn(async () => true),
}));

const RATES = [{ nameEn: 'Dhaka', nameBn: null, feePoysha: 6000, freeAbovePoysha: null }];

const { default: ProductPage, generateMetadata } = await import('../page');
const { getProductBySlug, fetchTopCategories } = await import('../../../../../lib/api/catalog');
const { Breadcrumb } = await import('../../../../../components/product/Breadcrumb');
const { ProductGallery } = await import('../../../../../components/product/ProductGallery');
const { BuyBox } = await import('../../../../../components/product/BuyBox');
const { BuyingFacts } = await import('../../../../../components/product/BuyingFacts');
const { ShareButton } = await import('../../../../../components/product/ShareButton');
const { SaveButton } = await import('../../../../../components/wishlist/SaveButton');
const { HandlingCard } = await import('../../../../../components/product/HandlingCard');
const { RelatedProducts } = await import('../../../../../components/product/RelatedProducts');
const { RatingSummary } = await import('../../../../../components/product/RatingSummary');
const { JsonLd } = await import('../../../../../components/seo/JsonLd');
const { ProductReviews } = await import('../../../../../components/reviews/ProductReviews');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;

const elementsOf = (node: ReactNode): AnyElement[] => {
  if (Array.isArray(node)) {
    return node.flatMap(elementsOf);
  }
  if (!isValidElement(node)) {
    return [];
  }
  const element = node as AnyElement;
  return [element, ...elementsOf(element.props.children)];
};

const params = (locale = 'en', slug = 'ajwa-dates', query: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale, slug }),
  searchParams: Promise.resolve(query),
});
const PRODUCT = productDetail();
const TREE = [category()];

describe('product page', () => {
  beforeEach(() => {
    vi.mocked(getProductBySlug).mockReset().mockResolvedValue({ ok: true, product: PRODUCT });
    vi.mocked(fetchTopCategories).mockReset().mockResolvedValue(TREE);
  });

  it('assembles breadcrumb, gallery, buy box, handling and related products', async () => {
    const tree = elementsOf(await ProductPage(params()));
    const of = (type: unknown) => tree.find((el) => el.type === type);

    expect(of(Breadcrumb)?.props.category).toBe(TREE[0]);
    expect(of(ProductGallery)?.props).toMatchObject({ images: PRODUCT.images, name: 'Ajwa Dates' });
    expect(of(BuyBox)?.props.variants).toBe(PRODUCT.variants);
    expect(of(HandlingCard)?.props.handling).toBe(PRODUCT.handling);
    expect(of(RelatedProducts)?.props).toMatchObject({ slug: 'ajwa-dates', categorySlug: 'dates' });
  });

  it('answers what delivery costs, how to pay and what if, and shares the page’s own address', async () => {
    const tree = elementsOf(await ProductPage(params('bn', 'ajwa-dates', { reviews: '3' })));
    const of = (type: unknown) => tree.find((el) => el.type === type);

    expect(of(BuyingFacts)?.props).toEqual({
      rates: RATES,
      takesOnline: true,
      isPerishable: false,
    });
    expect(of(ShareButton)?.props.title).toBe('আজওয়া খেজুর');
    expect(of(ShareButton)?.props.url).toMatch(/^https?:\/\/[^/]+\/bn\/p\/ajwa-dates$/);
    expect(of(SaveButton)?.props).toMatchObject({
      slug: 'ajwa-dates',
      name: 'আজওয়া খেজুর',
      saved: true,
    });
  });

  it('lists the published reviews below the product, and links the rating to them', async () => {
    const tree = elementsOf(await ProductPage(params()));

    expect(tree.find((el) => el.type === ProductReviews)?.props).toEqual({
      productId: PRODUCT.id,
      slug: 'ajwa-dates',
      rating: PRODUCT.rating,
      shown: 6,
    });
    expect(tree.find((el) => el.type === RatingSummary)?.props.href).toBe('#reviews');
  });

  it('shows six more reviews for each "show more" step in the address', async () => {
    const tree = elementsOf(await ProductPage(params('en', 'ajwa-dates', { reviews: '3' })));

    expect(tree.find((el) => el.type === ProductReviews)?.props.shown).toBe(18);
  });

  it('names the gallery in the reader’s language', async () => {
    const tree = elementsOf(await ProductPage(params('bn')));
    expect(tree.find((el) => el.type === ProductGallery)?.props.name).toBe('আজওয়া খেজুর');
  });

  it('answers 404 for an unknown or unpublished product', async () => {
    vi.mocked(getProductBySlug).mockResolvedValue({ ok: false, notFound: true });
    await expect(ProductPage(params())).rejects.toBe(NOT_FOUND);
  });

  it('shows its error state, not a 404, when the API fails', async () => {
    vi.mocked(getProductBySlug).mockResolvedValue({ ok: false, notFound: false });

    const page = (await ProductPage(params())) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('t:pdp.error');
  });

  it('gives search engines the product and the trail to it', async () => {
    const tree = elementsOf(await ProductPage(params()));
    const facts = tree.filter((el) => el.type === JsonLd).map((el) => el.props.data);

    expect(facts).toEqual([
      expect.objectContaining({ '@type': 'Product', name: 'Ajwa Dates' }),
      expect.objectContaining({ '@type': 'BreadcrumbList' }),
    ]);
    expect(JSON.stringify(facts[1])).toContain('"name":"Dates"');
  });

  it('titles the page with the product name and the shop, and shares its main picture', async () => {
    const words = {
      title: 'Ajwa Dates · t:pdp.titleSuffix',
      description: 'Soft Ajwa dates from Madinah.',
    };
    const image = { url: 'https://cdn.example.test/ajwa-1.jpg', alt: 'A bowl of Ajwa dates' };

    await expect(generateMetadata(params())).resolves.toEqual({
      ...words,
      alternates: {
        canonical: '/en/p/ajwa-dates',
        languages: {
          bn: '/bn/p/ajwa-dates',
          en: '/en/p/ajwa-dates',
          'x-default': '/bn/p/ajwa-dates',
        },
      },
      openGraph: {
        type: 'website',
        siteName: 't:pdp.titleSuffix',
        locale: 'en_US',
        ...words,
        url: '/en/p/ajwa-dates',
        images: [image],
      },
      twitter: { card: 'summary_large_image', ...words, images: [image] },
    });
  });

  it('shares the first picture, named after the product, when none is marked as main', async () => {
    const images = [{ url: 'https://cdn.example.test/a.jpg', altText: null, isPrimary: false }];
    vi.mocked(getProductBySlug).mockResolvedValue({
      ok: true,
      product: productDetail({ images }),
    });

    expect((await generateMetadata(params('bn'))).openGraph?.images).toEqual([
      { url: 'https://cdn.example.test/a.jpg', alt: 'আজওয়া খেজুর' },
    ]);
  });

  it('shares the shop’s picture, and no description, for a product with neither yet', async () => {
    vi.mocked(getProductBySlug).mockResolvedValue({
      ok: true,
      product: productDetail({ images: [], descriptionEn: null, descriptionBn: null }),
    });

    const metadata = await generateMetadata(params());

    expect(metadata).not.toHaveProperty('description');
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({ url: '/images/brand/share-en.jpg' }),
    ]);
  });

  it('adds no metadata when the product cannot be loaded', async () => {
    vi.mocked(getProductBySlug).mockResolvedValue({ ok: false, notFound: true });
    await expect(generateMetadata(params())).resolves.toEqual({});
  });
});
