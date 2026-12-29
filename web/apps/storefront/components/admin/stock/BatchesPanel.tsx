import { formatCount, formatPoysha } from '@barakah/ui';
import Link from 'next/link';

import type { Loaded } from '../../../lib/admin/orders/api';
import { fill } from '../../../lib/admin/plural';
import type { Paged, StockBatch } from '../../../lib/admin/stock/api';
import { BATCH_STATE_LABELS, BATCHES_COPY, LINE_COPY } from '../../../lib/admin/stock/copy';
import {
  PRODUCT_SECTIONS,
  productStockHref,
  type ProductStockQuery,
} from '../../../lib/admin/stock/query';
import { BATCH_STATES } from '../../../lib/admin/stock/rules';
import { formatOrderDate } from '../../../lib/orders/format';
import { Pagination } from '../Pagination';
import { BatchCostForm } from './BatchCostForm';
import { ChangeDetails } from './ChangeDetails';
import { NoticeArea } from './NoticeArea';
import { EmptyList, LoadFailed, Pill } from './parts';
import { WriteOffControls } from './WriteOffControls';

const LOCALE = 'en';

const lotText = (batchCode: string | null): string =>
  batchCode ? fill(BATCHES_COPY.lot, { code: batchCode }) : BATCHES_COPY.noLot;

const expiryText = ({ expiresAt, isExpired }: StockBatch): string =>
  expiresAt
    ? fill(isExpired ? LINE_COPY.expiredOn : LINE_COPY.expires, {
        date: formatOrderDate(expiresAt, LOCALE),
      })
    : BATCHES_COPY.noExpiry;

/** The purchase cost and its form. The API leaves the cost out for a role that may not see it. */
function BatchCost({ batch }: { batch: StockBatch }) {
  const { unitCostPoysha } = batch;
  if (unitCostPoysha === undefined) {
    return null;
  }
  return (
    <ChangeDetails
      value={
        unitCostPoysha === null
          ? BATCHES_COPY.noCost
          : fill(BATCHES_COPY.cost, { price: formatPoysha(unitCostPoysha, LOCALE) })
      }
      label={fill(BATCHES_COPY.changeCost, {
        batch: lotText(batch.batchCode),
        pack: batch.variantNameEn,
        hub: batch.warehouseCode,
      })}
    >
      <BatchCostForm batchId={batch.id} unitCostPoysha={unitCostPoysha} />
    </ChangeDetails>
  );
}

function BatchRow({ batch }: { batch: StockBatch }) {
  return (
    <li className="space-y-1 py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-semibold break-words text-ink">
          {batch.variantNameEn}{' '}
          <span className="font-normal text-subtle">
            · <span className="font-mono text-xs">{batch.warehouseCode}</span>
          </span>
        </p>
        <p className="text-sm font-semibold whitespace-nowrap text-ink">
          {fill(BATCHES_COPY.left, { count: formatCount(batch.quantity) })}
        </p>
      </div>
      <p className="text-xs break-words text-subtle">
        {lotText(batch.batchCode)} ·{' '}
        {fill(BATCHES_COPY.received, { date: formatOrderDate(batch.receivedAt, LOCALE) })}
      </p>
      <p className="text-xs text-subtle">
        {batch.isExpired ? <Pill tone="bad">{expiryText(batch)}</Pill> : expiryText(batch)}
      </p>
      <BatchCost batch={batch} />
      {batch.quantity > 0 ? (
        <WriteOffControls
          batchId={batch.id}
          left={batch.quantity}
          isExpired={batch.isExpired}
          names={{
            batch: lotText(batch.batchCode),
            pack: batch.variantNameEn,
            hub: batch.warehouseCode,
          }}
        />
      ) : null}
    </li>
  );
}

function BatchList({
  productId,
  query,
  result,
}: {
  productId: string;
  query: ProductStockQuery;
  result: Loaded<Paged<StockBatch>>;
}) {
  const hrefOf = (batchPage: number) =>
    productStockHref(productId, { ...query, batchPage }, 'batches');
  if (!result.ok) {
    return <LoadFailed message={BATCHES_COPY.loadError} retryHref={hrefOf(query.batchPage)} />;
  }
  const { items, meta } = result.data;
  if (items.length === 0) {
    return (
      <EmptyList
        message={BATCHES_COPY.empty[query.batches]}
        firstPageHref={meta.totalItems > 0 ? hrefOf(1) : undefined}
      />
    );
  }
  return (
    <>
      <ul className="divide-y divide-border">
        {items.map((batch) => (
          <BatchRow key={batch.id} batch={batch} />
        ))}
      </ul>
      <Pagination page={query.batchPage} meta={meta} hrefOf={hrefOf} label={BATCHES_COPY.title} />
    </>
  );
}

/** A product's deliveries, those with units left or those used up, ten at a time. */
export function BatchesPanel({
  productId,
  query,
  result,
}: {
  productId: string;
  query: ProductStockQuery;
  result: Loaded<Paged<StockBatch>>;
}) {
  return (
    <section
      id={PRODUCT_SECTIONS.batches}
      aria-labelledby="batches-title"
      className="min-w-0 scroll-mt-4 space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <div>
        <h2 id="batches-title" className="font-display text-xl font-semibold text-ink">
          {BATCHES_COPY.title}
        </h2>
        <p className="mt-1 text-sm text-subtle">{BATCHES_COPY.intro}</p>
      </div>
      <nav aria-label={BATCHES_COPY.stateFilter}>
        <ul className="flex flex-wrap gap-2">
          {BATCH_STATES.map((state) => {
            const current = query.batches === state;
            return (
              <li key={state}>
                <Link
                  href={productStockHref(
                    productId,
                    { ...query, batches: state, batchPage: 1 },
                    'batches',
                  )}
                  aria-current={current ? 'page' : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                    current
                      ? 'border-brand bg-brand text-white'
                      : 'border-border bg-white text-ink hover:border-brand hover:text-brand'
                  }`}
                >
                  {BATCH_STATE_LABELS[state]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <NoticeArea>
        <BatchList productId={productId} query={query} result={result} />
      </NoticeArea>
    </section>
  );
}
