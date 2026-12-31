import { LocalizedName, pickLocalized } from '@barakah/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ListingView } from '../../../../components/listing/ListingView';
import { categoryCrumb, Crumbs } from '../../../../components/product/Breadcrumb';
import { JsonLd } from '../../../../components/seo/JsonLd';
import type { StorefrontLocale } from '../../../../i18n/messages';
import { fetchTopCategories, getCategoryBySlug } from '../../../../lib/api/catalog';
import { parseListing, type SearchParams } from '../../../../lib/listing';
import { categoryPath } from '../../../../lib/routes';
import { categoryBreadcrumbJsonLd } from '../../../../lib/seo/jsonLd';
import { listingMetadata } from '../../../../lib/seo/listingMetadata';

/** Prices and stock are live, so the page renders per request (its data is cached per minute). */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale: requested, slug } = await params;
  const locale = requested as StorefrontLocale;
  const result = await getCategoryBySlug(slug);
  if (!result.ok) {
    return {};
  }
  const { category } = result;
  const name = pickLocalized(category, locale).text;
  const t = await getTranslations({ locale, namespace: 'listing' });
  return listingMetadata(locale, categoryPath(category.slug), parseListing(await searchParams), {
    name,
    description: t('categoryDescription', { name }),
    imageUrl: category.imageUrl,
  });
}

/**
 * One category's products, those of the categories beneath it included. An unknown or
 * switched-off category is a 404; a catalog that cannot be read is not.
 */
export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale: requested, slug } = await params;
  const locale = requested as StorefrontLocale;
  setRequestLocale(locale);
  const [result, categories, list, t] = await Promise.all([
    getCategoryBySlug(slug),
    fetchTopCategories(),
    searchParams.then(parseListing),
    getTranslations({ locale }),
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
        {t('listing.error')}
      </p>
    );
  }

  const { category, ancestors } = result;
  const name = <LocalizedName entity={category} locale={locale} />;

  return (
    <>
      <JsonLd data={categoryBreadcrumbJsonLd([...ancestors, category], t('header.home'), locale)} />
      <ListingView
        title={name}
        breadcrumb={<Crumbs links={ancestors.map(categoryCrumb)} current={name} />}
        categories={categories}
        category={category}
        list={list}
      />
    </>
  );
}
