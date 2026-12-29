import { PackagePlus } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { PAGING_COPY } from '../../../lib/admin/paging';
import { fill } from '../../../lib/admin/plural';
import type { Hub, StockLine } from '../../../lib/admin/stock/api';
import { LINE_COPY, RECEIVE_COPY, STOCK_COPY } from '../../../lib/admin/stock/copy';
import { receiveHref } from '../../../lib/admin/stock/query';
import { QUIET_BUTTON } from '../fields';

// What the stock list and a product's stock page both draw.

const TONES = {
  good: 'border-green-200 bg-green-50 text-green-800',
  bad: 'border-red-200 bg-red-50 text-red-800',
  quiet: 'border-border bg-warm text-ink',
} as const;

export function Pill({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** A line's hub, saying when it is closed: nothing there is for sale, whatever its count. */
export const hubName = (line: StockLine, hubs: readonly Hub[]): string => {
  const isClosed = hubs.some((hub) => hub.id === line.warehouseId && !hub.isActive);
  return isClosed
    ? fill(STOCK_COPY.closedHub, { name: line.warehouseNameEn })
    : line.warehouseNameEn;
};

/** Out or Low, or nothing when there is enough. */
export function LevelPill({ line }: { line: StockLine }) {
  if (line.quantityAvailable === 0) {
    return <Pill tone="bad">{LINE_COPY.out}</Pill>;
  }
  return line.isLow ? <Pill tone="quiet">{LINE_COPY.low}</Pill> : null;
}

/** Opens the delivery form, for one product when it is given. */
export function ReceiveLink({ productId }: { productId?: string | undefined }) {
  return (
    <Link
      href={receiveHref({ product: productId })}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
    >
      <PackagePlus aria-hidden="true" size={16} />
      {RECEIVE_COPY.open}
    </Link>
  );
}

/** A list that could not be loaded, with a link that asks for it again. */
export function LoadFailed({ message, retryHref }: { message: string; retryHref: string }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-ink"
    >
      <p>{message}</p>
      <Link href={retryHref} className={`${QUIET_BUTTON} mt-4`}>
        {STOCK_COPY.retry}
      </Link>
    </div>
  );
}

/**
 * An empty list. `firstPageHref` is given when the list has items on other pages: a saved
 * link can point past the end once the list has shrunk.
 */
export function EmptyList({
  message,
  firstPageHref,
}: {
  message: string;
  firstPageHref?: string | undefined;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center text-sm text-subtle">
      <p>{firstPageHref ? PAGING_COPY.pastEnd : message}</p>
      {firstPageHref ? (
        <Link href={firstPageHref} className={`${QUIET_BUTTON} mt-4`}>
          {PAGING_COPY.firstPage}
        </Link>
      ) : null}
    </div>
  );
}
