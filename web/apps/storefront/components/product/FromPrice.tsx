import { formatPoysha } from '@barakah/ui';
import { useLocale, useTranslations } from 'next-intl';

import type { ProductListItem } from '../../lib/api/catalog';

/** The cheapest size's price, with "from" only where there is a choice of sizes. */
export function FromPrice({ product }: { product: ProductListItem }) {
  const t = useTranslations('product');
  const price = formatPoysha(product.fromPricePoysha, useLocale());
  if (!(product.sizeCount > 1)) {
    return price;
  }
  return t.rich('fromPrice', {
    price,
    small: (chunks) => <span className="font-sans text-xs font-medium">{chunks}</span>,
  });
}
