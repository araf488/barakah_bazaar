import { formatPoysha } from '@barakah/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';

import type { CustomerOrder } from '../../../lib/admin/customers/api';
import { CUSTOMER_ORDERS_COPY } from '../../../lib/admin/customers/copy';
import type { Loaded } from '../../../lib/admin/orders/api';
import { ordersHref } from '../../../lib/admin/orders/query';
import { fill } from '../../../lib/admin/plural';
import { formatOrderDate } from '../../../lib/orders/format';
import { OrderStatusPill } from '../orders/OrderStatusPill';
import { LoadFailed } from '../stock/parts';

const LOCALE = 'en';

/** The number, opening the order where it can be worked on, for the roles that may. */
function OrderNumber({ order, isLinked }: { order: CustomerOrder; isLinked: boolean }) {
  const { orderNumber } = order;
  return isLinked ? (
    <Link
      href={ordersHref({ page: 1, search: orderNumber })}
      className="inline-flex min-h-11 items-center font-mono text-sm font-semibold break-all text-brand underline underline-offset-4"
    >
      {orderNumber}
    </Link>
  ) : (
    <span className="font-mono text-sm font-semibold break-all text-ink">{orderNumber}</span>
  );
}

function Orders({ orders, isLinked }: { orders: readonly CustomerOrder[]; isLinked: boolean }) {
  return (
    <ul className="divide-y divide-border">
      {orders.map((order) => (
        <li
          key={order.orderNumber}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto_7rem]"
        >
          <span className="min-w-0">
            <OrderNumber order={order} isLinked={isLinked} />
            <span className="block text-xs text-subtle">
              {fill(CUSTOMER_ORDERS_COPY.placed, {
                date: formatOrderDate(order.placedAt, LOCALE),
              })}
            </span>
          </span>
          <OrderStatusPill status={order.status} />
          <span className="text-sm font-semibold text-ink sm:text-right">
            {formatPoysha(order.totalPoysha, LOCALE)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A customer's last few orders, to read only. It fails on its own, leaving the account usable. */
export function CustomerOrders({
  result,
  retryHref,
  isLinked,
}: {
  result: Loaded<CustomerOrder[]>;
  retryHref: string;
  isLinked: boolean;
}) {
  const body = (): ReactNode => {
    if (!result.ok) {
      return <LoadFailed message={CUSTOMER_ORDERS_COPY.loadError} retryHref={retryHref} />;
    }
    return result.data.length === 0 ? (
      <p className="text-sm text-subtle">{CUSTOMER_ORDERS_COPY.empty}</p>
    ) : (
      <Orders orders={result.data} isLinked={isLinked} />
    );
  };
  return (
    <section
      aria-labelledby="customer-orders"
      className="space-y-3 rounded-2xl border border-border bg-white p-5"
    >
      <div className="space-y-1">
        <h2 id="customer-orders" className="font-display text-xl font-semibold text-ink">
          {CUSTOMER_ORDERS_COPY.heading}
        </h2>
        <p className="text-sm text-subtle">{CUSTOMER_ORDERS_COPY.what}</p>
      </div>
      {body()}
    </section>
  );
}
