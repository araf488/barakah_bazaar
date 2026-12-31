import { useTranslations } from 'next-intl';

import type { ProductListResult } from '../../lib/api/catalog';
import type { CartLineView } from '../../lib/cart/view';
import { ROUTES } from '../../lib/routes';
import { ProductCards } from '../product/ProductCards';
import { SectionHeading } from './SectionHeading';

const MESSAGE =
  'rounded-2xl border border-border bg-white px-6 py-12 text-center text-sm text-subtle';

interface NewArrivalsProps {
  result: ProductListResult;
  /** Cart lines by product slug, so each card shows its quick-add state. */
  cartLines: ReadonlyMap<string, CartLineView[]>;
}

function Products({ result, cartLines }: NewArrivalsProps) {
  const t = useTranslations('home.products');

  if (!result.ok) {
    return (
      <p role="alert" className={MESSAGE}>
        {t('error')}
      </p>
    );
  }
  if (result.page.items.length === 0) {
    return <p className={MESSAGE}>{t('emptyAll')}</p>;
  }
  return <ProductCards items={result.page.items} cartLines={cartLines} />;
}

/**
 * The newest products. Named for what it is: the API has no "featured" flag, so "Featured" or
 * "Handpicked for you" would be a claim nobody made.
 */
export function NewArrivals(props: NewArrivalsProps) {
  const t = useTranslations('home.products');

  return (
    <section
      aria-labelledby="new-arrivals-title"
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
    >
      <SectionHeading id="new-arrivals-title" href={ROUTES.products} listName={t('listName')}>
        {t('title')}
      </SectionHeading>
      <Products {...props} />
    </section>
  );
}
