import type { OrderStatus } from '../../checkout/api';
import type { OrderListQuery } from './api';
import { ORDER_SEARCH_MAX_LENGTH, ORDER_STATUSES } from './rules';

/** The staff order list's address: `/admin/orders?status=…&search=…&paymentHeld=true&page=…`. */
export const ADMIN_ORDERS_PATH = '/admin/orders';

export const orderDetailPath = (id: string): string =>
  `${ADMIN_ORDERS_PATH}/${encodeURIComponent(id)}`;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

/**
 * The list's filters from its address. Anything unreadable falls back to the default rather
 * than an error page: a hand-edited link still shows orders.
 */
export const parseOrderQuery = (params: Params | undefined): OrderListQuery => {
  const page = Number.parseInt(first(params?.page), 10);
  const status = first(params?.status) as OrderStatus;
  const search = first(params?.search).slice(0, ORDER_SEARCH_MAX_LENGTH);
  return {
    page: Number.isInteger(page) && page > 1 ? page : 1,
    ...(ORDER_STATUSES.includes(status) ? { status } : {}),
    ...(search ? { search } : {}),
    ...(first(params?.paymentHeld) === 'true' ? { paymentHeld: true } : {}),
  };
};

/** A query to link to; a filter may be absent or explicitly empty. */
export interface OrderHrefQuery {
  page: number;
  status?: OrderStatus | undefined;
  search?: string | undefined;
  paymentHeld?: true | undefined;
}

/** The list's address for a query; page 1 and empty filters are left out. */
export const ordersHref = (query: OrderHrefQuery): string => {
  const params = new URLSearchParams();
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.search) {
    params.set('search', query.search);
  }
  if (query.paymentHeld) {
    params.set('paymentHeld', 'true');
  }
  if (query.page > 1) {
    params.set('page', String(query.page));
  }
  const text = params.toString();
  return text ? `${ADMIN_ORDERS_PATH}?${text}` : ADMIN_ORDERS_PATH;
};
