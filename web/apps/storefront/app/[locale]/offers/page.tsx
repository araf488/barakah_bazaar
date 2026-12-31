import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { ListingView } from '../../../components/listing/ListingView';
import { PromoCodes } from '../../../components/offers/PromoCodes';
import { Crumbs } from '../../../components/product/Breadcrumb';
import type { StorefrontLocale } from '../../../i18n/messages';
import { fetchTopCategories } from '../../../lib/api/catalog';
import { parseOffers, type SearchParams } from '../../../lib/listing';
import { fetchAnnouncedPromotions } from '../../../lib/promotions/announced';
import { ROUTES } from '../../../lib/routes';
import { listingMetadata } from '../../../lib/seo/listingMetadata';

/** Prices and codes are live, so the page renders per request (its data is cached per minute). */
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const locale = (await params).locale as StorefrontLocale;
  const t = await getTranslations({ locale, namespace: 'offers' });
  return listingMetadata(locale, ROUTES.offers, parseOffers(await searchParams), {
    name: t('title'),
    description: t('description'),
  });
}

/** The promo codes anyone may use, then every product with a size below its usual price. */
export default async function OffersPage({ params, searchParams }: Props) {
  const locale = (await params).locale as StorefrontLocale;
  setRequestLocale(locale);
  const [list, categories, promotions, t] = await Promise.all([
    searchParams.then(parseOffers),
    fetchTopCategories(),
    fetchAnnouncedPromotions(),
    getTranslations({ locale, namespace: 'offers' }),
  ]);
  const title = t('title');

  return (
    <ListingView
      title={title}
      breadcrumb={<Crumbs links={[]} current={title} />}
      categories={categories}
      list={list}
    >
      <PromoCodes promotions={promotions} />
    </ListingView>
  );
}
