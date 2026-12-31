import { CartConstants } from './cart.constants';
import { CartAddition, OrderedLine } from './cart.repository';
import { ReorderShortfallDto } from './dto/cart.dto';

export interface ReorderPlan {
  additions: CartAddition[];
  /** Lines the basket will hold fewer of than the order did, or none. */
  shortfalls: ReorderShortfallDto[];
}

interface BasketState {
  /** Units already in the basket, by variant. */
  held: ReadonlyMap<string, number>;
  /** Units that can be sold, by variant. */
  available: ReadonlyMap<string, number>;
  now: Date;
}

const isOnSale = ({ variant }: OrderedLine, now: Date): boolean =>
  variant.isActive &&
  variant.product.isActive &&
  variant.product.publishedAt !== null &&
  variant.product.publishedAt <= now;

/**
 * What to add so the basket holds what an order did.
 *
 * It tops each line up to the ordered quantity instead of adding that quantity again, so asking
 * twice does not double the basket. What is off sale, short of stock, or past the basket's own
 * limits is reported rather than left out in silence.
 */
export const planReorder = (
  lines: readonly OrderedLine[],
  { held, available, now }: BasketState,
): ReorderPlan => {
  const plan: ReorderPlan = { additions: [], shortfalls: [] };
  let freeLines = CartConstants.MaxLines - held.size;

  lines.forEach((line) => {
    const { variantId, quantity: wanted } = line;
    const already = held.get(variantId) ?? 0;
    const hasRoom = already > 0 || freeLines > 0;
    const sellable = hasRoom && isOnSale(line, now) ? (available.get(variantId) ?? 0) : 0;
    const target = Math.min(wanted, sellable, CartConstants.MaxQuantityPerLine);
    const quantity = Math.max(0, target - already);

    if (quantity > 0) {
      plan.additions.push({ variantId, quantity, unitPricePoysha: line.variant.pricePoysha });
      freeLines -= already > 0 ? 0 : 1;
    }
    if (already + quantity < wanted) {
      plan.shortfalls.push({
        productNameEn: line.productNameEn,
        productNameBn: line.productNameBn,
        variantNameEn: line.variantNameEn,
        orderedQuantity: wanted,
        basketQuantity: already + quantity,
      });
    }
  });

  return plan;
};
