import { cookies } from 'next/headers';

import type { Order } from '../checkout/api';
import { guestApi, type GuestOrder } from './api';
import { visitorCaller } from './caller';
import { LAST_ORDER_COOKIE, type OrderProof, parseLastOrder } from './lastOrder';

const NOT_FOUND = 404;
const TOO_MANY_REQUESTS = 429;

/** Why an order could not be shown; message keys under `track.errors`. */
export type FindError = 'notFound' | 'tooFast' | 'unavailable';

export type FoundOrder =
  { ok: true; order: GuestOrder; proof: OrderProof } | { ok: false; error: FindError };

const errorFor = (status: number): FindError => {
  if (status === NOT_FOUND) return 'notFound';
  return status === TOO_MANY_REQUESTS ? 'tooFast' : 'unavailable';
};

/** The order number and phone this browser placed or looked up last. */
export const lastOrderProof = async (): Promise<OrderProof | null> =>
  parseLastOrder((await cookies()).get(LAST_ORDER_COOKIE)?.value);

/** One look-up. Call it once per page view: the API counts them. */
export const findGuestOrder = async (proof: OrderProof): Promise<FoundOrder> => {
  const result = await guestApi.find(await visitorCaller(), proof);
  return result.ok
    ? { ok: true, order: result.data, proof }
    : { ok: false, error: errorFor(result.status) };
};

/** Its history as the timeline draws it. A guest is told each step, never what staff wrote. */
export const trackableOrder = (
  order: GuestOrder,
): Pick<Order, 'status' | 'placedAt'> & Required<Pick<Order, 'events'>> => ({
  status: order.status,
  placedAt: order.placedAt,
  events: order.events.map((event) => ({ ...event, fromStatus: null, note: null })),
});
