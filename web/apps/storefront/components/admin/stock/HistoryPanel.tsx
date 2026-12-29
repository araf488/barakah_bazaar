import { formatCount } from '@barakah/ui';

import { formatTime } from '../../../lib/admin/dashboard/format';
import type { Loaded } from '../../../lib/admin/orders/api';
import { fill } from '../../../lib/admin/plural';
import type { Paged, StockChange } from '../../../lib/admin/stock/api';
import { BATCHES_COPY, HISTORY_COPY, REASON_LABELS } from '../../../lib/admin/stock/copy';
import {
  PRODUCT_SECTIONS,
  productStockHref,
  type ProductStockQuery,
} from '../../../lib/admin/stock/query';
import { formatOrderDate } from '../../../lib/orders/format';
import { Pagination } from '../Pagination';
import { EmptyList, LoadFailed } from './parts';

const LOCALE = 'en';

/** "+40" or "-3". */
const deltaText = (delta: number): string =>
  `${delta < 0 ? '-' : '+'}${formatCount(Math.abs(delta))}`;

/** Who did it. A sale has nobody: the order took the stock. */
const actorText = ({ actorName, reason }: StockChange): string | null => {
  if (actorName === null && reason === 'SALE') {
    return null;
  }
  return fill(HISTORY_COPY.by, { name: actorName ?? HISTORY_COPY.unnamed });
};

function ChangeRow({ change }: { change: StockChange }) {
  const actor = actorText(change);
  return (
    <li className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 py-3 first:pt-0 last:pb-0">
      <p
        className={`text-right text-sm font-semibold tabular-nums ${change.delta < 0 ? 'text-ink' : 'text-green-800'}`}
      >
        {deltaText(change.delta)}
      </p>
      <div className="min-w-0 space-y-1">
        <p className="text-sm break-words text-ink">
          <span className="font-semibold">{REASON_LABELS[change.reason]}</span>
          {actor ? ` ${actor}` : null}
        </p>
        <p className="text-xs break-words text-subtle">
          {change.variantNameEn} · <span className="font-mono">{change.warehouseCode}</span>
          {change.batchCode ? ` · ${fill(BATCHES_COPY.lot, { code: change.batchCode })}` : null}
        </p>
        {change.note ? <p className="text-xs break-words text-ink">{change.note}</p> : null}
        <p className="text-xs text-subtle">
          <time dateTime={change.createdAt}>
            {formatOrderDate(change.createdAt, LOCALE)}, {formatTime(new Date(change.createdAt))}
          </time>
        </p>
      </div>
    </li>
  );
}

function ChangeList({
  productId,
  query,
  result,
}: {
  productId: string;
  query: ProductStockQuery;
  result: Loaded<Paged<StockChange>>;
}) {
  const hrefOf = (historyPage: number) =>
    productStockHref(productId, { ...query, historyPage }, 'history');
  if (!result.ok) {
    return <LoadFailed message={HISTORY_COPY.loadError} retryHref={hrefOf(query.historyPage)} />;
  }
  const { items, meta } = result.data;
  if (items.length === 0) {
    return (
      <EmptyList
        message={HISTORY_COPY.empty}
        firstPageHref={meta.totalItems > 0 ? hrefOf(1) : undefined}
      />
    );
  }
  return (
    <>
      <ol className="divide-y divide-border">
        {items.map((change) => (
          <ChangeRow key={change.id} change={change} />
        ))}
      </ol>
      <Pagination page={query.historyPage} meta={meta} hrefOf={hrefOf} label={HISTORY_COPY.title} />
    </>
  );
}

/** Who changed a product's counts, when and why, latest first, ten at a time. */
export function HistoryPanel({
  productId,
  query,
  result,
}: {
  productId: string;
  query: ProductStockQuery;
  result: Loaded<Paged<StockChange>>;
}) {
  return (
    <section
      id={PRODUCT_SECTIONS.history}
      aria-labelledby="history-title"
      className="min-w-0 scroll-mt-4 space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <h2 id="history-title" className="font-display text-xl font-semibold text-ink">
        {HISTORY_COPY.title}
      </h2>
      <ChangeList productId={productId} query={query} result={result} />
    </section>
  );
}
