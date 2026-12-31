import { LocalizedName, pickLocalized } from '@barakah/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { Eyebrow } from '../../../../components/Eyebrow';
import { Breadcrumb } from '../../../../components/product/Breadcrumb';
import { BuyBox } from '../../../../components/product/BuyBox';
import { BuyingFacts } from '../../../../components/product/BuyingFacts';
import { HandlingCard } from '../../../../components/product/HandlingCard';
import { ProductDescription } from '../../../../components/product/ProductDescription';
import { ProductGallery } from '../../../../components/product/ProductGallery';
import { RatingSummary } from '../../../../components/product/RatingSummary';
import { RelatedProducts } from '../../../../components/product/RelatedProducts';
import { ShareButton } from '../../../../components/product/ShareButton';
import {
  ProductReviews,
  REVIEWS_ANCHOR,
  REVIEWS_PARAM,
} from '../../../../components/reviews/ProductReviews';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { SaveButton } from '../../../../components/wishlist/SaveButton';
import type { StorefrontLocale } from '../../../../i18n/messages';
import {
  fetchTopCategories,
  findCategoryBySlug,
  getProductBySlug,
  type ProductDetail,
} from '../../../../lib/api/catalog';
import { fetchDeliveryRates } from '../../../../lib/delivery/rates';
import { pickDescription } from '../../../../lib/description';
import { fetchTakesOnlinePayment } from '../../../../lib/payments/shopOffer';
import { reviewsToShow } from '../../../../lib/reviews/rules';
import { productPath } from '../../../../lib/routes';
import { absoluteUrl } from '../../../../lib/site';
import { localizedPath, pageAlternates } from '../../../../lib/seo/alternates';
import { clipDescription } from '../../../../lib/seo/clip';
import { breadcrumbJsonLd, productJsonLd } from '../../../../lib/seo/jsonLd';
import { brandShareImage, socialCard, type SocialImage } from '../../../../lib/seo/social';
import { isProductSaved } from '../../../../lib/wishlist/getWishlist';

/** Prices and stock are live, so the page renders per request (its data is cached per minute). */
export const dynamic = 'force-dynamic';

interface ProductPageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** The product's own picture on a shared link, or the shop's when it has none yet. */
const shareImageFor = (
  product: Pick<ProductDetail, 'images'>,
  name: string,
  fallback: SocialImage,
): SocialImage => {
  const main = product.images.find((image) => image.isPrimary) ?? product.images[0];
  return main ? { url: main.url, alt: main.altText ?? name } : fallback;
};

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const result = await getProductBySlug(slug);
  if (!result.ok) {
    return {};
  }
  const appLocale = locale as StorefrontLocale;
  const { product } = result;
  const t = await getTranslations({ locale: appLocale });
  const siteName = t('pdp.titleSuffix');
  const name = pickLocalized(product, appLocale).text;
  const title = `${name} · ${siteName}`;
  const paragraph = pickDescription(product, appLocale)?.paragraphs[0];
  const description = paragraph ? clipDescription(paragraph) : undefined;
  const path = productPath(product.slug);
  const shopImage = brandShareImage(appLocale, t('metadata.shareImageAlt'));
  return {
    title,
    ...(description ? { description } : {}),
    alternates: pageAlternates(appLocale, path),
    ...socialCard({
      locale: appLocale,
      siteName,
      title,
      description,
      path: localizedPath(appLocale, path),
      image: shareImageFor(product, name, shopImage),
    }),
  };
}

/**
 * Product detail: breadcrumb, gallery, name and rating, size and price, what delivery costs and
 * what happens if something is wrong, how it travels, the description, the published reviews, and more from the same category. An unknown or
 * unpublished slug is a 404.
 */
export default async function ProductPage({ params, searchParams }: ProductPageProps) {
  const { locale, slug } = await params;
  const shownReviews = reviewsToShow((await searchParams)?.[REVIEWS_PARAM]);
  setRequestLocale(locale as StorefrontLocale);
  const [result, categories, rates, takesOnline, saved, t] = await Promise.all([
    getProductBySlug(slug),
    fetchTopCategories(),
    fetchDeliveryRates(),
    fetchTakesOnlinePayment(),
    isProductSaved(slug),
    getTranslations(),
  ]);

  if (!result.ok && result.notFound) {
    notFound();
  }
  if (!result.ok) {
    return (
      <p
        role="alert"
        className="mx-auto max-w-7xl px-4 py-24 text-center text-sm text-subtle sm:px-6 lg:px-8"
      >
        {t('pdp.error')}
      </p>
    );
  }

  const { product } = result;
  const category = findCategoryBySlug(categories, product.categorySlug);
  const appLocale = locale as StorefrontLocale;
  const name = pickLocalized(product, appLocale).text;
  const trail = { homeLabel: t('header.home'), category, product };

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4 pb-16 sm:px-6 lg:px-8">
      <JsonLd data={productJsonLd(product, appLocale)} />
      <JsonLd data={breadcrumbJsonLd(trail, appLocale)} />
      <Breadcrumb category={category} product={product} />
      <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2 xl:gap-16">
        <ProductGallery images={product.images} name={name} />
        <div className="space-y-6">
          <div>
            {category ? (
              <Eyebrow className="mb-2 text-subtle">
                <LocalizedName entity={category} locale={appLocale} />
              </Eyebrow>
            ) : null}
            <h1 className="mb-3 font-display text-3xl leading-tight font-semibold text-ink sm:text-4xl">
              <LocalizedName entity={product} locale={appLocale} />
            </h1>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <RatingSummary rating={product.rating} href={`#${REVIEWS_ANCHOR}`} />
              <div className="flex items-center gap-2">
                <SaveButton slug={product.slug} name={name} saved={saved} />
                <ShareButton
                  title={name}
                  url={absoluteUrl(localizedPath(appLocale, productPath(product.slug)))}
                />
              </div>
            </div>
          </div>
          <BuyBox slug={product.slug} variants={product.variants} />
          <BuyingFacts
            rates={rates}
            takesOnline={takesOnline}
            isPerishable={product.handling.isPerishable}
          />
          <HandlingCard handling={product.handling} />
          <ProductDescription product={product} />
        </div>
      </div>
      <ProductReviews
        productId={product.id}
        slug={product.slug}
        rating={product.rating}
        shown={shownReviews}
      />
      <Suspense fallback={null}>
        <RelatedProducts
          slug={product.slug}
          categorySlug={product.categorySlug}
          category={category}
        />
      </Suspense>
    </div>
  );
}
