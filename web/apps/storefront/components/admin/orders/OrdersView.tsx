import { formatPoysha } from '@barakah/ui';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import Link from 'next/link';

import type { Loaded, OrderListQuery, OrderPage } from '../../../lib/admin/orders/api';
import { ORDERS_COPY, PAYMENT_METHOD_LABELS, STATUS_LABELS } from '../../../lib/admin/orders/copy';
import { ADMIN_ORDERS_PATH, orderDetailPath, ordersHref } from '../../../lib/admin/orders/query';
import {
  needsCustomerCall,
  ORDER_SEARCH_MAX_LENGTH,
  ORDER_STATUSES,
} from '../../../lib/admin/orders/rules';
import { countLabel } from '../../../lib/admin/plural';
import type { Order, OrderStatus } from '../../../lib/checkout/api';
import { formatOrderDate } from '../../../lib/orders/format';
import { CallFirstPill, OrderStatusPill, PaymentHeldPill } from './OrderStatusPill';

const LOCALE = 'en';
const QUIET_BUTTON =
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand';

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

/** Where the order goes: the most specific place name it has. */
const placeOf = (order: Order): string => order.area ?? order.unit ?? order.district;

function OrderRow({ order }: { order: Order }) {
  return (
    <li>
      <Link
        href={orderDetailPath(order.id)}
        className="grid min-h-11 gap-x-4 gap-y-0.5 rounded-xl border border-border bg-white px-4 py-2.5 transition-colors hover:border-brand sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_auto_auto] sm:items-center"
      >
        <span className="min-w-0">
          <span dir="ltr" className="block truncate font-mono text-sm font-semibold text-ink">
            {order.orderNumber}
          </span>
          <span className="block text-xs text-subtle">
            {fill(ORDERS_COPY.placed, { date: formatOrderDate(order.placedAt, LOCALE) })}
          </span>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink">{order.recipientName}</span>
          <span className="block truncate text-xs text-subtle">{placeOf(order)}</span>
        </span>
        <span className="text-sm sm:text-right">
          <span className="block font-semibold text-ink">
            {formatPoysha(order.totalPoysha, LOCALE)}
          </span>
          <span className="block text-xs text-subtle">
            {PAYMENT_METHOD_LABELS[order.paymentMethod]}
          </span>
        </span>
        <span className="flex flex-wrap gap-1.5 sm:flex-col sm:items-end sm:justify-self-end">
          <OrderStatusPill status={order.status} />
          {order.paymentHeld ? <PaymentHeldPill /> : null}
          {needsCustomerCall(order) ? <CallFirstPill /> : null}
        </span>
      </Link>
    </li>
  );
}

function SearchForm({ query }: { query: OrderListQuery }) {
  return (
    <form
      action={ADMIN_ORDERS_PATH}
      method="get"
      role="search"
      className="flex flex-wrap items-end gap-2"
    >
      {query.status ? <input type="hidden" name="status" value={query.status} /> : null}
      {query.paymentHeld ? <input type="hidden" name="paymentHeld" value="true" /> : null}
      <div className="min-w-0 flex-1 basis-64">
        <label htmlFor="order-search" className="mb-1.5 block text-sm font-semibold text-ink">
          {ORDERS_COPY.searchLabel}
        </label>
        <input
          id="order-search"
          name="search"
          type="search"
          defaultValue={query.search ?? ''}
          maxLength={ORDER_SEARCH_MAX_LENGTH}
          aria-describedby="order-search-hint"
          className="min-h-11 w-full rounded-xl border border-border bg-white px-4 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
        />
      </div>
      <button
        type="submit"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
      >
        <Search aria-hidden="true" size={16} />
        {ORDERS_COPY.searchSubmit}
      </button>
      {query.search ? (
        <Link href={ordersHref({ ...query, page: 1, search: undefined })} className={QUIET_BUTTON}>
          {ORDERS_COPY.clear}
        </Link>
      ) : null}
      <p id="order-search-hint" className="w-full text-xs text-subtle">
        {ORDERS_COPY.searchHint}
      </p>
    </form>
  );
}

/** The statuses, and the confirmed orders that wait for their payment to be approved. */
const FILTERS: readonly { label: string; status?: OrderStatus; paymentHeld?: true }[] = [
  { label: ORDERS_COPY.allStatuses },
  { label: ORDERS_COPY.paymentHeld, paymentHeld: true },
  ...ORDER_STATUSES.map((status) => ({ label: STATUS_LABELS[status], status })),
];

function StatusFilter({ query }: { query: OrderListQuery }) {
  return (
    <nav aria-label={ORDERS_COPY.statusFilter}>
      <ul className="flex flex-wrap gap-2">
        {FILTERS.map(({ label, status, paymentHeld }) => {
          const current = query.status === status && query.paymentHeld === paymentHeld;
          return (
            <li key={label}>
              <Link
                href={ordersHref({ page: 1, status, search: query.search, paymentHeld })}
                aria-current={current ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                  current
                    ? 'border-brand bg-brand text-white'
                    : 'border-border bg-white text-ink hover:border-brand hover:text-brand'
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Pagination({ query, page }: { query: OrderListQuery; page: OrderPage }) {
  const { totalPages, hasNextPage } = page.meta;
  if (totalPages <= 1) {
    return null;
  }
  return (
    <nav
      aria-label={fill(ORDERS_COPY.pageOf, { page: query.page, pages: totalPages })}
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className="text-sm text-subtle">
        {fill(ORDERS_COPY.pageOf, { page: query.page, pages: totalPages })}
      </p>
      <div className="flex gap-2">
        {query.page > 1 ? (
          <Link href={ordersHref({ ...query, page: query.page - 1 })} className={QUIET_BUTTON}>
            <ChevronLeft aria-hidden="true" size={16} />
            {ORDERS_COPY.previous}
          </Link>
        ) : null}
        {hasNextPage ? (
          <Link href={ordersHref({ ...query, page: query.page + 1 })} className={QUIET_BUTTON}>
            {ORDERS_COPY.next}
            <ChevronRight aria-hidden="true" size={16} />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

function Results({ query, result }: { query: OrderListQuery; result: Loaded<OrderPage> }) {
  if (!result.ok) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-ink"
      >
        <p>{ORDERS_COPY.loadError}</p>
        <Link href={ordersHref(query)} className={`${QUIET_BUTTON} mt-4`}>
          {ORDERS_COPY.retry}
        </Link>
      </div>
    );
  }
  if (result.data.items.length === 0) {
    const filtered = Boolean(query.status || query.search || query.paymentHeld);
    return (
      <p className="rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center text-sm text-subtle">
        {filtered ? ORDERS_COPY.empty : ORDERS_COPY.emptyAll}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-1.5">
        {result.data.items.map((order) => (
          <OrderRow key={order.id} order={order} />
        ))}
      </ul>
      <Pagination query={query} page={result.data} />
    </div>
  );
}

/** The staff order list: search, status filter, one row per order, pages of twenty. */
export function OrdersView({
  query,
  result,
}: {
  query: OrderListQuery;
  result: Loaded<OrderPage>;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="font-display text-3xl font-semibold text-ink">{ORDERS_COPY.title}</h1>
        {result.ok ? (
          <p className="text-sm text-subtle">
            {countLabel(ORDERS_COPY.count, result.data.meta.totalItems)}
          </p>
        ) : null}
      </div>
      <SearchForm query={query} />
      <StatusFilter query={query} />
      <Results query={query} result={result} />
    </div>
  );
}
