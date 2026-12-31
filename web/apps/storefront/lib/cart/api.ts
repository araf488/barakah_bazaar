import { type CallerContext, callApi } from '../auth/api';

// Server-side client for the API's cart (src/modules/cart). Signed-in only: the API has no
// guest cart, which is why guests keep theirs in a cookie (lib/cart/guestCart.ts).

export interface CartItem {
  id: string;
  variantId: string;
  sku: string;
  productNameEn: string;
  productNameBn: string;
  variantNameEn: string;
  productSlug: string;
  imageUrl: string | null;
  quantity: number;
  unitPricePoysha: number;
  unitPricePoyshaAtAdd: number;
  priceChanged: boolean;
  lineTotalPoysha: number;
  lineTotalFormatted: string;
  availableQuantity: number;
  exceedsStock: boolean;
}

export interface Cart {
  items: CartItem[];
  subtotalPoysha: number;
  subtotalFormatted: string;
  itemCount: number;
  hasPriceChanges: boolean;
  hasStockIssues: boolean;
}

/** Something an order held that the cart could not be given as much of. */
export interface ReorderShortfall {
  productNameEn: string;
  productNameBn: string;
  variantNameEn: string;
  orderedQuantity: number;
  /** How many the cart holds now; 0 when it could not be added. */
  basketQuantity: number;
}

const CART_PATH = '/cart';
const ITEMS_PATH = '/cart/items';

export const cartApi = {
  get: (caller: CallerContext) => callApi<Cart>('GET', CART_PATH, caller),
  add: (caller: CallerContext, variantId: string, quantity: number) =>
    callApi<Cart>('POST', ITEMS_PATH, caller, { variantId, quantity }),
  reorder: (caller: CallerContext, orderId: string) =>
    callApi<{ cart: Cart; shortfalls: ReorderShortfall[] }>(
      'POST',
      `${CART_PATH}/orders/${encodeURIComponent(orderId)}`,
      caller,
    ),
  update: (caller: CallerContext, itemId: string, quantity: number) =>
    callApi<Cart>('PATCH', `${ITEMS_PATH}/${encodeURIComponent(itemId)}`, caller, { quantity }),
  remove: (caller: CallerContext, itemId: string) =>
    callApi<Cart>('DELETE', `${ITEMS_PATH}/${encodeURIComponent(itemId)}`, caller),
};
