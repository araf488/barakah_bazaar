import { formatPoysha } from '@barakah/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';

import type { Loaded } from '../../../lib/admin/orders/api';
import { PAYMENT_METHOD_LABELS } from '../../../lib/admin/orders/copy';
import { orderDetailPath } from '../../../lib/admin/orders/query';
import type { LedgerQuery, PaymentPage, PaymentTransaction } from '../../../lib/admin/payments/api';
import {
  DIRECTION_LABELS,
  fillCopy,
  LEDGER_COPY,
  TRANSACTION_STATUS_LABELS,
  transactionStatusLabel,
} from '../../../lib/admin/payments/copy';
import {
  ADMIN_PAYMENTS_PATH,
  DIRECTIONS,
  FOLLOWED_CLAIMS,
  ledgerHref,
  STUCK_CLAIMS,
  TRANSACTION_STATUSES,
} from '../../../lib/admin/payments/query';
import { formatOrderMoment } from '../../../lib/orders/format';
import { ResolveClaimForm } from './ResolveClaimForm';

const LOCALE = 'en';
const QUIET_BUTTON =
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition hover:border-brand hover:text-brand';
const SELECT =
  'min-h-11 rounded-xl border border-border bg-white px-3 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30';

/** Unfinished refunds, the ones staff must act on first. */
const REFUND_LISTS = [
  { label: LEDGER_COPY.stuckClaims, list: STUCK_CLAIMS },
  { label: LEDGER_COPY.followedClaims, list: FOLLOWED_CLAIMS },
];

function LedgerRow({ row, canResolve }: { row: PaymentTransaction; canResolve: boolean }) {
  const refund = row.direction === 'REFUND';
  const provider = PAYMENT_METHOD_LABELS[row.method];
  return (
    <li className="space-y-2 rounded-2xl border border-border bg-white p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4">
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-ink">
            {DIRECTION_LABELS[row.direction]} · {provider} ·{' '}
            <span className="font-normal text-subtle">{transactionStatusLabel(row)}</span>
          </p>
          <p className="text-xs text-subtle">
            <time dateTime={row.createdAt}>{formatOrderMoment(row.createdAt, LOCALE)}</time>
          </p>
          {row.gatewayReference ? (
            <p dir="ltr" className="font-mono text-xs break-all text-subtle">
              {fillCopy(LEDGER_COPY.reference, { reference: row.gatewayReference })}
            </p>
          ) : null}
          {row.gatewayTransactionId ? (
            <p dir="ltr" className="font-mono text-xs break-all text-subtle">
              {fillCopy(LEDGER_COPY.transaction, { id: row.gatewayTransactionId })}
            </p>
          ) : null}
          {row.failureReason ? <p className="text-xs text-red-800">{row.failureReason}</p> : null}
        </div>
        <div className="text-right">
          <p className={`font-semibold ${refund ? 'text-red-800' : 'text-ink'}`}>
            {refund ? '−' : ''}
            {formatPoysha(row.amountPoysha, LOCALE)}
          </p>
          <Link
            href={orderDetailPath(row.orderId)}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline"
          >
            {LEDGER_COPY.order}
          </Link>
        </div>
      </div>
      {canResolve && row.refundProgress === 'NEEDS_CHECK' ? (
        <details className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-amber-900">
            {LEDGER_COPY.resolveTitle}
          </summary>
          <p className="mb-3 text-sm text-amber-900">
            {fillCopy(LEDGER_COPY.stuckHint, { provider })}
          </p>
          <ResolveClaimForm claimId={row.id} provider={provider} />
        </details>
      ) : null}
    </li>
  );
}

function Filters({ query }: { query: LedgerQuery }) {
  return (
    <form action={ADMIN_PAYMENTS_PATH} method="get" className="flex flex-wrap items-end gap-2">
      <div>
        <label htmlFor="ledger-status" className="mb-1.5 block text-sm font-semibold text-ink">
          {LEDGER_COPY.statusLabel}
        </label>
        <select
          id="ledger-status"
          name="status"
          defaultValue={query.status ?? ''}
          className={SELECT}
        >
          <option value="">{LEDGER_COPY.allStatuses}</option>
          {TRANSACTION_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TRANSACTION_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="ledger-direction" className="mb-1.5 block text-sm font-semibold text-ink">
          {LEDGER_COPY.kindLabel}
        </label>
        <select
          id="ledger-direction"
          name="direction"
          defaultValue={query.direction ?? ''}
          className={SELECT}
        >
          <option value="">{LEDGER_COPY.allDirections}</option>
          {DIRECTIONS.map((direction) => (
            <option key={direction} value={direction}>
              {DIRECTION_LABELS[direction]}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
      >
        {LEDGER_COPY.apply}
      </button>
      {REFUND_LISTS.map(({ label, list }) => (
        <Link
          key={label}
          href={ledgerHref(list)}
          aria-current={list.refundProgress === query.refundProgress ? 'page' : undefined}
          className={`${QUIET_BUTTON} aria-[current=page]:border-brand aria-[current=page]:text-brand`}
        >
          {label}
        </Link>
      ))}
    </form>
  );
}

function Pagination({ query, page }: { query: LedgerQuery; page: PaymentPage }) {
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  if (pages <= 1) {
    return null;
  }
  const label = fillCopy(LEDGER_COPY.pageOf, { page: query.page, pages });
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-subtle">{label}</p>
      <div className="flex gap-2">
        {query.page > 1 ? (
          <Link href={ledgerHref({ ...query, page: query.page - 1 })} className={QUIET_BUTTON}>
            <ChevronLeft aria-hidden="true" size={16} />
            {LEDGER_COPY.previous}
          </Link>
        ) : null}
        {query.page < pages ? (
          <Link href={ledgerHref({ ...query, page: query.page + 1 })} className={QUIET_BUTTON}>
            {LEDGER_COPY.next}
            <ChevronRight aria-hidden="true" size={16} />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

/** The payment ledger, newest first, and settling stuck online refunds for a super admin. */
export function LedgerView({
  query,
  result,
  canResolve,
}: {
  query: LedgerQuery;
  result: Loaded<PaymentPage>;
  canResolve: boolean;
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-ink">{LEDGER_COPY.title}</h1>
        <p className="mt-1 text-sm text-subtle">{LEDGER_COPY.intro}</p>
      </div>
      <Filters query={query} />
      {result.ok ? (
        <LedgerBody query={query} page={result.data} canResolve={canResolve} />
      ) : (
        <div
          role="alert"
          className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-ink"
        >
          <p>{LEDGER_COPY.loadError}</p>
          <Link href={ledgerHref(query)} className={`${QUIET_BUTTON} mt-4`}>
            {LEDGER_COPY.retry}
          </Link>
        </div>
      )}
    </div>
  );
}

function LedgerBody({
  query,
  page,
  canResolve,
}: {
  query: LedgerQuery;
  page: PaymentPage;
  canResolve: boolean;
}) {
  if (page.items.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center text-sm text-subtle">
        {LEDGER_COPY.empty}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {page.items.map((row) => (
          <LedgerRow key={row.id} row={row} canResolve={canResolve} />
        ))}
      </ul>
      <Pagination query={query} page={page} />
    </div>
  );
}
