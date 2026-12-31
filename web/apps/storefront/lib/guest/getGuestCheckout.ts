import { cookies } from 'next/headers';

import { getCart } from '../cart/getCart';
import { GUEST_CART_COOKIE, type GuestLine, parseGuestCart } from '../cart/guestCart';
import type { CartView } from '../cart/view';
import type { QuoteOutcome, SlotsOutcome } from '../checkout/delivery';
import type { CheckoutErrorKey } from '../checkout/errors';
import { guestApi, type GuestLineInput } from './api';
import { visitorCaller } from './caller';
import { GUEST_DETAILS_COOKIE, type GuestDetails, parseGuestDetails } from './details';
import { guestErrorFor } from './errors';

export interface GuestCheckoutData {
  cart: CartView;
  /** What the shopper saved on this page before, or `null` when they have yet to. */
  details: GuestDetails | null;
  /** Both `null` until there is a place to quote. */
  quote: QuoteOutcome | null;
  slots: SlotsOutcome | null;
}

export const linesToSend = (lines: readonly GuestLine[]): GuestLineInput[] =>
  lines.map(({ v, q }) => ({ variantId: v, quantity: q }));

/** Everything the checkout page shows somebody who is not signed in. */
export const getGuestCheckout = async (): Promise<GuestCheckoutData> => {
  const [cart, jar, caller] = await Promise.all([getCart(), cookies(), visitorCaller()]);
  const details = parseGuestDetails(jar.get(GUEST_DETAILS_COOKIE)?.value);
  if (!details || cart.lines.length === 0) {
    return { cart, details, quote: null, slots: null };
  }
  const lines = linesToSend(parseGuestCart(jar.get(GUEST_CART_COOKIE)?.value));
  const [quote, slots] = await Promise.all([
    guestApi.quote(caller, lines, details),
    guestApi.slots(caller, lines, details),
  ]);
  return {
    cart,
    details,
    quote: quote.ok
      ? { ok: true, quote: quote.data }
      : { ok: false, error: guestErrorFor(quote.status, quote.message) },
    slots: slots.ok
      ? { ok: true, slots: slots.data }
      : { ok: false, error: guestErrorFor(slots.status, slots.message) },
  };
};

/**
 * Why a guest's order cannot be placed as the page stands, or `null` when it can: the details
 * first, then whether the basket reaches them, then the basket, then how to pay for it.
 */
export const guestBlocker = (
  { cart, details, quote, slots }: GuestCheckoutData,
  payable: boolean,
): CheckoutErrorKey | null => {
  if (!details) return 'noDetails';
  if (quote && !quote.ok) return quote.error;
  if (slots && !slots.ok) return slots.error;
  if (cart.hasStockIssues || cart.lines.some((line) => line.unavailable)) return 'stock';
  return payable ? null : 'cashTooLarge';
};
