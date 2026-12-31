import { useTranslations } from 'next-intl';

import type { ProductListItem } from '../../lib/api/catalog';
import type { CartLineView } from '../../lib/cart/view';
import type { AnnouncedPromotion } from '../../lib/promotions/announced';
import { ROUTES } from '../../lib/routes';
import { PromoCodes } from '../offers/PromoCodes';
import { SectionHeading } from './SectionHeading';
import { ShelfRow } from './ShelfRow';

/** A row that holds the page back is worse than a shorter one: the rest are on the offers page. */
const CODES_ON_HOME = 3;

interface OffersShelfProps {
  items: ProductListItem[];
  promotions: AnnouncedPromotion[];
  cartLines: ReadonlyMap<string, CartLineView[]>;
}

/** Running promo codes and reduced products; left out entirely while there are neither. */
export function OffersShelf({ items, promotions, cartLines }: OffersShelfProps) {
  const t = useTranslations('offers');
  if (items.length === 0 && promotions.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="offers-title"
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
    >
      <SectionHeading id="offers-title" href={ROUTES.offers} listName={t('listName')}>
        {t('title')}
      </SectionHeading>
      <PromoCodes promotions={promotions.slice(0, CODES_ON_HOME)} heading="h3" />
      {items.length > 0 ? <ShelfRow items={items} cartLines={cartLines} /> : null}
    </section>
  );
}
