import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { CategoryShelf } from '../../components/home/CategoryShelf';
import { CategoryTiles } from '../../components/home/CategoryTiles';
import { DeliveryFacts } from '../../components/home/DeliveryFacts';
import { Hero } from '../../components/home/Hero';
import { NewArrivals } from '../../components/home/NewArrivals';
import { OffersShelf } from '../../components/home/OffersShelf';
import { PromoPanels } from '../../components/home/PromoPanels';
import { JsonLd } from '../../components/seo/JsonLd';
import type { StorefrontLocale } from '../../i18n/messages';
import { fetchTopCategories, listProducts } from '../../lib/api/catalog';
import { getCart } from '../../lib/cart/getCart';
import { linesBySlug } from '../../lib/cart/view';
import { loadShelves, NEW_ARRIVALS_LIMIT, SHELF_LIMIT } from '../../lib/homeShelves';
import { fetchTakesOnlinePayment } from '../../lib/payments/shopOffer';
import { fetchAnnouncedPromotions } from '../../lib/promotions/announced';
import { ROUTES } from '../../lib/routes';
import { pageAlternates } from '../../lib/seo/alternates';
import { shopJsonLd } from '../../lib/seo/jsonLd';

/**
 * Rendered per request: products and categories must come from the running API, never from
 * whatever answered (or failed to) during `next build`.
 */
export const dynamic = 'force-dynamic';

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

/** The title and share card are the layout's; only the address is this page's own. */
export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: pageAlternates(locale as StorefrontLocale, ROUTES.home) };
}

/** Shelves above the two editorial panels; the rest follow them. */
const SHELVES_BEFORE_PANELS = 2;

/**
 * Hero, categories, what is on offer, the newest products, a shelf per category with two editorial panels among
 * them, then how delivery and payment work. Everything is waited for: products that stream in
 * later never appear for a visitor without JavaScript, and each list is cached for a minute.
 */
export default async function HomePage({ params }: HomePageProps) {
  const [{ locale }, categories, newest, reduced, promotions, cart, takesOnline] =
    await Promise.all([
      params,
      fetchTopCategories(),
      listProducts({ limit: NEW_ARRIVALS_LIMIT }),
      listProducts({ limit: SHELF_LIMIT, onOffer: true }),
      fetchAnnouncedPromotions(),
      getCart(),
      fetchTakesOnlinePayment(),
    ]);
  const appLocale = locale as StorefrontLocale;
  setRequestLocale(appLocale);
  const [t, shelves] = await Promise.all([
    getTranslations({ locale: appLocale }),
    loadShelves(categories),
  ]);
  const names = { name: t('pdp.titleSuffix'), otherName: t('metadata.otherName') };
  const cartLines = linesBySlug(cart);
  const [above, below] = [
    shelves.slice(0, SHELVES_BEFORE_PANELS),
    shelves.slice(SHELVES_BEFORE_PANELS),
  ].map((part) =>
    part.map((shelf) => (
      <CategoryShelf key={shelf.category.id} shelf={shelf} cartLines={cartLines} />
    )),
  );

  return (
    <>
      <JsonLd data={shopJsonLd(appLocale, names)} />
      <Hero />
      <CategoryTiles categories={categories} />
      <OffersShelf
        items={reduced.ok ? reduced.page.items : []}
        promotions={promotions}
        cartLines={cartLines}
      />
      <NewArrivals result={newest} cartLines={cartLines} />
      {above}
      <PromoPanels />
      {below}
      <DeliveryFacts takesOnline={takesOnline} />
    </>
  );
}
