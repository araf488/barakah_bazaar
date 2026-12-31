import { formatPoysha } from '@barakah/ui';
import { ChevronLeft, Phone } from 'lucide-react';
import Link from 'next/link';

import type { Loaded } from '../../../lib/admin/orders/api';
import { ORDER_DETAIL_COPY, STATUS_LABELS } from '../../../lib/admin/orders/copy';
import { ADMIN_ORDERS_PATH } from '../../../lib/admin/orders/query';
import type { OrderPaymentSummary } from '../../../lib/admin/payments/api';
import { placeLine } from '../../../lib/account/format';
import type { Order } from '../../../lib/checkout/api';
import { formatOrderDate, formatOrderMoment } from '../../../lib/orders/format';
import { OrderPayments } from '../payments/OrderPayments';
import { OrderMoves } from './OrderMoves';
import { OrderStatusPill } from './OrderStatusPill';
import { PaymentCheck } from './PaymentCheck';

const LOCALE = 'en';
const CARD = 'rounded-2xl border border-border bg-white p-5';
const CARD_TITLE = 'font-display text-xl font-semibold text-ink';

function Totals({ order }: { order: Order }) {
  const rows: { label: string; poysha: number }[] = [
    { label: ORDER_DETAIL_COPY.subtotal, poysha: order.subtotalPoysha },
    { label: ORDER_DETAIL_COPY.delivery, poysha: order.deliveryFeePoysha },
    ...(order.discountPoysha > 0
      ? [{ label: ORDER_DETAIL_COPY.discount, poysha: -order.discountPoysha }]
      : []),
  ];
  return (
    <dl className="space-y-1 border-t border-border pt-3 text-sm">
      {rows.map(({ label, poysha }) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-subtle">{label}</dt>
          <dd className="text-ink">
            {poysha < 0 ? '−' : ''}
            {formatPoysha(Math.abs(poysha), LOCALE)}
          </dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 pt-1 text-base font-semibold">
        <dt className="text-ink">{ORDER_DETAIL_COPY.total}</dt>
        <dd className="text-ink">{formatPoysha(order.totalPoysha, LOCALE)}</dd>
      </div>
    </dl>
  );
}

function Items({ order }: { order: Order }) {
  return (
    <section aria-labelledby="items-title" className={`${CARD} space-y-3`}>
      <h2 id="items-title" className={CARD_TITLE}>
        {ORDER_DETAIL_COPY.items}
      </h2>
      <ul className="space-y-2">
        {order.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-4 text-sm">
            <span className="min-w-0">
              <span className="block text-ink">{item.productNameEn}</span>
              <span className="block text-xs text-subtle">
                {item.variantNameEn} · <span dir="ltr">{item.sku}</span> ·{' '}
                {ORDER_DETAIL_COPY.quantity.replace('{count}', String(item.quantity))}
              </span>
            </span>
            <span className="shrink-0 text-ink">{formatPoysha(item.lineTotalPoysha, LOCALE)}</span>
          </li>
        ))}
      </ul>
      <Totals order={order} />
    </section>
  );
}

function DeliverTo({ order }: { order: Order }) {
  return (
    <section aria-labelledby="deliver-title" className={`${CARD} space-y-2 text-sm`}>
      <h2 id="deliver-title" className={CARD_TITLE}>
        {ORDER_DETAIL_COPY.deliverTo}
      </h2>
      <p className="font-medium text-ink">
        {order.recipientName}
        {order.isGuest ? (
          <span className="ml-2 inline-flex rounded-full border border-border bg-warm px-2.5 py-0.5 text-xs font-semibold text-ink">
            {ORDER_DETAIL_COPY.guest}
          </span>
        ) : null}
      </p>
      <a
        href={`tel:${order.phone}`}
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-brand underline-offset-4 hover:underline"
      >
        <Phone aria-hidden="true" size={16} />
        <span dir="ltr">{order.phone}</span>
        <span className="sr-only">{ORDER_DETAIL_COPY.call.replace('{phone}', order.phone)}</span>
      </a>
      <p className="text-subtle">
        {placeLine(order)}, {order.division}
      </p>
      {order.guestEmail ? (
        <p className="text-subtle">
          <span className="block text-xs font-semibold">{ORDER_DETAIL_COPY.guestEmail}</span>
          <span className="break-all text-ink">{order.guestEmail}</span>
        </p>
      ) : null}
      {order.customerNote ? (
        <div className="rounded-xl bg-warm p-3">
          <p className="text-xs font-semibold text-subtle">{ORDER_DETAIL_COPY.customerNote}</p>
          <p className="whitespace-pre-line text-ink">{order.customerNote}</p>
        </div>
      ) : null}
    </section>
  );
}

function History({ order }: { order: Order }) {
  const events = order.events ?? [];
  return (
    <section aria-labelledby="history-title" className={`${CARD} space-y-3`}>
      <h2 id="history-title" className={CARD_TITLE}>
        {ORDER_DETAIL_COPY.history}
      </h2>
      <ol className="space-y-3 border-l-2 border-border pl-4">
        {events.map((event) => (
          <li key={`${event.createdAt}-${event.toStatus}`} className="text-sm">
            <p className="font-semibold text-ink">{STATUS_LABELS[event.toStatus]}</p>
            <p className="text-xs text-subtle">
              <time dateTime={event.createdAt}>{formatOrderMoment(event.createdAt, LOCALE)}</time>
            </p>
            {event.note ? <p className="mt-1 whitespace-pre-line text-ink">{event.note}</p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * One order for staff: where it stands and its next step, its money, what is in it, where it is
 * going, and every step it has taken with the notes left on them.
 */
export function OrderDetailView({
  order,
  payments,
}: {
  order: Order;
  payments: Loaded<OrderPaymentSummary>;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <Link
          href={ADMIN_ORDERS_PATH}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline"
        >
          <ChevronLeft aria-hidden="true" size={16} />
          {ORDER_DETAIL_COPY.back}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 dir="ltr" className="font-display text-3xl font-semibold text-ink">
            {order.orderNumber}
          </h1>
          <OrderStatusPill status={order.status} />
        </div>
        <p className="text-sm text-subtle">
          {ORDER_DETAIL_COPY.placed.replace('{date}', formatOrderDate(order.placedAt, LOCALE))}
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <PaymentCheck order={order} />
          <section aria-labelledby="actions-title" className={`${CARD} space-y-4`}>
            <h2 id="actions-title" className={CARD_TITLE}>
              {ORDER_DETAIL_COPY.actions}
            </h2>
            <OrderMoves order={order} />
          </section>
          <OrderPayments order={order} result={payments} />
          <History order={order} />
        </div>
        <div className="space-y-6">
          <Items order={order} />
          <DeliverTo order={order} />
        </div>
      </div>
    </div>
  );
}
