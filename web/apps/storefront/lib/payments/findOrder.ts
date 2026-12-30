import { accountCaller } from '../account/caller';
import { checkoutApi, type Order } from '../checkout/api';
import { ordersApi } from '../orders/api';

/**
 * How many of the newest orders are searched for a number. The API looks orders up by id only,
 * and the payment result page knows the number alone; the order it names was placed minutes ago,
 * so it is on the first page.
 */
export const ORDER_LOOKUP_LIMIT = 20;

/**
 * The signed-in shopper's order with this number, or `null` when it is not among their newest. Read
 * again by id, because only that says whether money is on its way back; the list's copy when it fails.
 */
export const findOrderByNumber = async (orderNumber: string): Promise<Order | null> => {
  const caller = await accountCaller();
  if (!caller) {
    return null;
  }
  const result = await ordersApi.list(caller, { status: null, page: 1, limit: ORDER_LOOKUP_LIMIT });
  const listed = result.ok
    ? result.data.items.find((order) => order.orderNumber === orderNumber)
    : undefined;
  if (!listed) {
    return null;
  }
  const whole = await checkoutApi.order(caller, listed.id);
  return whole.ok ? whole.data : listed;
};
