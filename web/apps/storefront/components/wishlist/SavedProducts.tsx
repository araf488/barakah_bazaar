import { pickLocalized } from '@barakah/ui';
import { Heart } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '../../i18n/navigation';
import type { CartLineView } from '../../lib/cart/view';
import { ROUTES } from '../../lib/routes';
import type { WishlistOutcome } from '../../lib/wishlist/getWishlist';
import { ProductCard } from '../product/ProductCard';
import { RemoveSaved } from './RemoveSaved';

const PANEL = 'rounded-2xl border border-border bg-white px-6 py-12 text-center text-ink';
const BUTTON =
  'mt-5 inline-flex min-h-11 items-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand active:scale-[0.98]';

interface SavedProductsProps {
  result: WishlistOutcome;
  /** Cart lines by product slug, so each card shows its quick-add state. */
  cartLines: ReadonlyMap<string, CartLineView[]>;
}

/** The saved products as ordinary cards, each with a way off the list. */
export function SavedProducts({ result, cartLines }: SavedProductsProps) {
  const t = useTranslations('wishlist');
  const locale = useLocale();

  if (!result.ok) {
    return (
      <div role="alert" className={PANEL}>
        <p>{t('loadError')}</p>
        <Link href={ROUTES.wishlist} className={BUTTON}>
          {t('retry')}
        </Link>
      </div>
    );
  }
  if (result.items.length === 0) {
    return (
      <div className={PANEL}>
        <Heart aria-hidden="true" size={40} className="mx-auto text-subtle" />
        <p className="mx-auto mt-3 max-w-md">{t('empty')}</p>
        <Link href={ROUTES.products} className={BUTTON}>
          {t('browse')}
        </Link>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
      {result.items.map((product) => (
        <li key={product.id} className="flex flex-col">
          <div className="flex-1">
            <ProductCard product={product} cartLines={cartLines.get(product.slug) ?? []} />
          </div>
          <RemoveSaved slug={product.slug} name={pickLocalized(product, locale).text} />
        </li>
      ))}
    </ul>
  );
}
