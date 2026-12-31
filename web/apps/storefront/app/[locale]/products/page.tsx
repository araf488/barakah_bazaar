import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ListingView } from '../../../components/listing/ListingView';
import { Crumbs } from '../../../components/product/Breadcrumb';
import type { StorefrontLocale } from '../../../i18n/messages';
import { fetchTopCategories } from '../../../lib/api/catalog';
import { parseListing, type SearchParams } from '../../../lib/listing';
import { ROUTES } from '../../../lib/routes';
import { listingMetadata } from '../../../lib/seo/listingMetadata';

/** Prices and stock are live, so the page renders per request (its data is cached per minute). */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const locale = (await params).locale as StorefrontLocale;
  const t = await getTranslations({ locale, namespace: 'listing' });
  return listingMetadata(locale, ROUTES.products, parseListing(await searchParams), {
    name: t('allProducts'),
    description: t('allDescription'),
  });
}

/** Everything the shop sells, a page at a time. */
export default async function ProductsPage({ params, searchParams }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  setRequestLocale(locale);
  const [list, categories, t] = await Promise.all([
    searchParams.then(parseListing),
    fetchTopCategories(),
    getTranslations({ locale, namespace: 'listing' }),
  ]);
  const title = t('allProducts');

  return (
    <ListingView
      title={title}
      breadcrumb={<Crumbs links={[]} current={title} />}
      categories={categories}
      list={list}
    />
  );
}
