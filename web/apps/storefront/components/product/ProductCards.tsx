import type { ProductListItem } from '../../lib/api/catalog';
import type { CartLineView } from '../../lib/cart/view';
import { ProductCard } from './ProductCard';

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-5';

/** The product grid of the home page and of every product list. */
export function ProductCards({
  items,
  cartLines,
}: {
  items: ProductListItem[];
  /** Cart lines by product slug, so each card shows its quick-add state. */
  cartLines: ReadonlyMap<string, CartLineView[]>;
}) {
  return (
    <ul className={GRID}>
      {items.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} cartLines={cartLines.get(product.slug) ?? []} />
        </li>
      ))}
    </ul>
  );
}
