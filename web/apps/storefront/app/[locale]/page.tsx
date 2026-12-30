import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { CategoryTiles } from '../../components/home/CategoryTiles';
import { DeliveryFacts } from '../../components/home/DeliveryFacts';
import { Hero } from '../../components/home/Hero';
import { NewArrivals } from '../../components/home/NewArrivals';
import { PromoPanels } from '../../components/home/PromoPanels';
import { JsonLd } from '../../components/seo/JsonLd';
import type { StorefrontLocale } from '../../i18n/messages';
import { fetchTopCategories } from '../../lib/api/catalog';
import { parseHomeFilter } from '../../lib/homeFilter';
import { fetchTakesOnlinePayment } from '../../lib/payments/shopOffer';
import { ROUTES } from '../../lib/routes';
import { pageAlternates } from '../../lib/seo/alternates';
import { shopJsonLd } from '../../lib/seo/jsonLd';

/**
 * Rendered per request: the grid depends on the query string, and the category tree must come
 * from the running API, never from whatever answered (or failed to) during `next build`.
 */
export const dynamic = 'force-dynamic';

interface HomePageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The title and share card are the layout's; only the address is this page's own. */
export async function generateMetadata({
  params,
}: Pick<HomePageProps, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: pageAlternates(locale as StorefrontLocale, ROUTES.home) };
}

/**
 * Hero, categories, new arrivals (filterable through the query string), how delivery and
 * payment work, and two editorial panels. The Figma's Flash Deals section is gone: the API has
 * no deals or sale windows to count down to.
 */
export default async function HomePage({ params, searchParams }: HomePageProps) {
  const [{ locale }, query, categories, takesOnline] = await Promise.all([
    params,
    searchParams,
    fetchTopCategories(),
    fetchTakesOnlinePayment(),
  ]);
  const appLocale = locale as StorefrontLocale;
  setRequestLocale(appLocale);
  const t = await getTranslations({ locale: appLocale });
  const names = { name: t('pdp.titleSuffix'), otherName: t('metadata.otherName') };
  const filter = parseHomeFilter(query);

  return (
    <>
      <JsonLd data={shopJsonLd(appLocale, names)} />
      <Hero />
      <CategoryTiles categories={categories} />
      <NewArrivals filter={filter} categories={categories} />
      <DeliveryFacts takesOnline={takesOnline} />
      <PromoPanels />
    </>
  );
}
