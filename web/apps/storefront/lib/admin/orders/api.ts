import { cache } from 'react';

import { callApi, callApiExplained } from '../../auth/api';
import type { Order, OrderStatus } from '../../checkout/api';
import { staffCaller } from '../session';
import { ORDERS_PAGE_SIZE } from './rules';

// The staff order routes (src/modules/order/admin-order.controller.ts).

export interface OrderPage {
  items: Order[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
  };
}

export interface OrderListQuery {
  page: number;
  status?: OrderStatus;
  search?: string;
  /** Only orders waiting for staff to approve their payment. */
  paymentHeld?: true;
}

const ADMIN_ORDERS_PATH = '/admin/orders';

export type Loaded<T> = { ok: true; data: T } | { ok: false; status: number };

/** The newest orders, filtered. Not ok without a staff session or when the API refuses. */
export const listStaffOrders = cache(async (query: OrderListQuery): Promise<Loaded<OrderPage>> => {
  const caller = await staffCaller();
  if (!caller) {
    return { ok: false, status: 401 };
  }
  const params = new URLSearchParams({ page: String(query.page), limit: String(ORDERS_PAGE_SIZE) });
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.search) {
    params.set('search', query.search);
  }
  if (query.paymentHeld) {
    params.set('paymentHeld', 'true');
  }
  return callApi<OrderPage>('GET', `${ADMIN_ORDERS_PATH}?${params}`, caller);
});

/** One order with its whole history, staff notes included. */
export const getStaffOrder = cache(async (id: string): Promise<Loaded<Order>> => {
  const caller = await staffCaller();
  if (!caller) {
    return { ok: false, status: 401 };
  }
  return callApi<Order>('GET', `${ADMIN_ORDERS_PATH}/${encodeURIComponent(id)}`, caller);
});

export const staffOrdersApi = {
  /** Keeps the refusal's message: illegal moves and unpaid online confirmations say why. */
  transition: (
    caller: Parameters<typeof callApi>[2],
    id: string,
    status: OrderStatus,
    note: string | null,
    calledCustomer: boolean,
  ) =>
    callApiExplained<Order>(
      'PATCH',
      `${ADMIN_ORDERS_PATH}/${encodeURIComponent(id)}/status`,
      caller,
      {
        status,
        ...(note ? { note } : {}),
        ...(calledCustomer ? { calledCustomer } : {}),
      },
    ),
};
