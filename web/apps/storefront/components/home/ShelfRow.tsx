import type { ProductListItem } from '../../lib/api/catalog';
import type { CartLineView } from '../../lib/cart/view';
import { ProductCard } from '../product/ProductCard';

interface ShelfRowProps {
  items: ProductListItem[];
  /** Cart lines by product slug, so each card shows its quick-add state. */
  cartLines: ReadonlyMap<string, CartLineView[]>;
}

/**
 * Products in one row: swiped on a phone, where the cut-off card shows there is more, and five
 * across on a wide screen.
 */
export function ShelfRow({ items, cartLines }: ShelfRowProps) {
  return (
    <ul className="scroll-row -mx-4 flex snap-x gap-3 px-4 pb-3 sm:-mx-6 sm:gap-4 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-5 lg:overflow-visible lg:px-0">
      {items.map((product) => (
        <li key={product.id} className="w-40 shrink-0 snap-start sm:w-52 lg:w-auto">
          <ProductCard product={product} cartLines={cartLines.get(product.slug) ?? []} />
        </li>
      ))}
    </ul>
  );
}
