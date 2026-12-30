import { formatPoysha } from '@barakah/ui';

import type { Loaded } from '../../../lib/admin/orders/api';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from '../../../lib/admin/orders/copy';
import { canCollectCash } from '../../../lib/admin/orders/rules';
import type { OrderPaymentSummary, PaymentTransaction } from '../../../lib/admin/payments/api';
import {
  DIRECTION_LABELS,
  ORDER_PAYMENT_COPY,
  transactionStatusLabel,
} from '../../../lib/admin/payments/copy';
import type { Order } from '../../../lib/checkout/api';
import { formatOrderMoment } from '../../../lib/orders/format';
import { CollectCashForm, RefundForm } from './MoneyForms';

const LOCALE = 'en';

function Figure({ label, poysha, strong }: { label: string; poysha: number; strong?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className={`font-display text-lg ${strong ? 'font-semibold text-ink' : 'text-ink'}`}>
        {formatPoysha(poysha, LOCALE)}
      </dd>
    </div>
  );
}

export function TransactionRow({ row }: { row: PaymentTransaction }) {
  const refund = row.direction === 'REFUND';
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border py-2 last:border-0">
      <span className="text-sm text-ink">
        {DIRECTION_LABELS[row.direction]} · {PAYMENT_METHOD_LABELS[row.method]} ·{' '}
        <span className="text-subtle">{transactionStatusLabel(row)}</span>
        <span className="block text-xs text-subtle">
          {formatOrderMoment(row.createdAt, LOCALE)}
        </span>
        {row.failureReason ? (
          <span className="block text-xs text-red-800">{row.failureReason}</span>
        ) : null}
      </span>
      <span className={`text-sm font-semibold ${refund ? 'text-red-800' : 'text-ink'}`}>
        {refund ? '−' : ''}
        {formatPoysha(row.amountPoysha, LOCALE)}
      </span>
    </li>
  );
}

/**
 * The order's money, from the ledger: what it costs, what came in, what went back and what is
 * still owed; every transaction; and the two things staff can do about it.
 */
export function OrderPayments({
  order,
  result,
}: {
  order: Order;
  result: Loaded<OrderPaymentSummary>;
}) {
  return (
    <section
      aria-labelledby="payment-title"
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="payment-title" className="font-display text-xl font-semibold text-ink">
          {ORDER_PAYMENT_COPY.title}
        </h2>
        <p className="text-sm text-subtle">
          {PAYMENT_METHOD_LABELS[order.paymentMethod]} ·{' '}
          {PAYMENT_STATUS_LABELS[order.paymentStatus]}
        </p>
      </div>
      {result.ok ? (
        <PaymentBody order={order} summary={result.data} />
      ) : (
        <p role="alert" className="text-sm text-red-800">
          {ORDER_PAYMENT_COPY.loadError}
        </p>
      )}
    </section>
  );
}

function PaymentBody({ order, summary }: { order: Order; summary: OrderPaymentSummary }) {
  const comingBack = summary.transactions
    .filter((row) => row.refundProgress !== null)
    .reduce((sum, row) => sum + row.amountPoysha, 0);
  // Money already on its way back cannot be refunded again, so the form goes with the last of it.
  const refundable = summary.capturedPoysha - summary.refundedPoysha - comingBack;
  return (
    <>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
        <Figure label={ORDER_PAYMENT_COPY.total} poysha={summary.totalPoysha} />
        <Figure label={ORDER_PAYMENT_COPY.captured} poysha={summary.capturedPoysha} />
        <Figure label={ORDER_PAYMENT_COPY.refunded} poysha={summary.refundedPoysha} />
        {comingBack > 0 ? (
          <Figure label={ORDER_PAYMENT_COPY.comingBack} poysha={comingBack} />
        ) : null}
        <Figure label={ORDER_PAYMENT_COPY.outstanding} poysha={summary.outstandingPoysha} strong />
      </dl>
      <div>
        <h3 className="mb-1 text-sm font-semibold text-subtle">
          {ORDER_PAYMENT_COPY.transactions}
        </h3>
        {summary.transactions.length > 0 ? (
          <ul>
            {summary.transactions.map((row) => (
              <TransactionRow key={row.id} row={row} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-subtle">{ORDER_PAYMENT_COPY.noTransactions}</p>
        )}
      </div>
      {canCollectCash(order, summary.outstandingPoysha) ? (
        <div className="border-t border-border pt-4">
          <CollectCashForm orderId={order.id} outstandingPoysha={summary.outstandingPoysha} />
        </div>
      ) : null}
      {refundable > 0 ? (
        <div className="border-t border-border pt-4">
          <RefundForm orderId={order.id} />
        </div>
      ) : null}
    </>
  );
}
