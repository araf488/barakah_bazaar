import { formatCount } from '@barakah/ui';
import { Search } from 'lucide-react';
import Link from 'next/link';

import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel, fill } from '../../../lib/admin/plural';
import type { Hub, Paged, StockLine } from '../../../lib/admin/stock/api';
import { LINE_COPY, STOCK_COPY, STOCK_FILTER_LABELS } from '../../../lib/admin/stock/copy';
import {
  ADMIN_STOCK_PATH,
  productStockPath,
  stockHref,
  type StockListQuery,
} from '../../../lib/admin/stock/query';
import { STOCK_FILTERS, STOCK_SEARCH_MAX_LENGTH } from '../../../lib/admin/stock/rules';
import { formatOrderDate } from '../../../lib/orders/format';
import { Pagination } from '../Pagination';
import { EmptyList, hubName, LevelPill, LoadFailed, Pill, ReceiveLink } from './parts';
import { StockTabs } from './StockTabs';

const LOCALE = 'en';
const INPUT =
  'min-h-11 w-full rounded-xl border border-border bg-white text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30';

/** Why fewer can be sold than are on the shelf, or null when they are the same. */
const shelfDetail = (line: StockLine): string | null => {
  const held = [
    [LINE_COPY.reserved, line.quantityReserved],
    [LINE_COPY.expired, line.quantityExpired],
  ] as const;
  const parts = held
    .filter(([, count]) => count > 0)
    .map(([label, count]) => fill(label, { count: formatCount(count) }));
  return parts.length > 0
    ? [fill(LINE_COPY.onShelf, { count: formatCount(line.quantityOnHand) }), ...parts].join(', ')
    : null;
};

/** The first expiry on the shelf: past when any unit there has expired. */
const expiryText = (line: StockLine): string | null =>
  line.nextExpiryAt
    ? fill(line.quantityExpired > 0 ? LINE_COPY.expiredOn : LINE_COPY.expires, {
        date: formatOrderDate(line.nextExpiryAt, LOCALE),
      })
    : null;

function StockRow({ line, hubs }: { line: StockLine; hubs: Hub[] }) {
  const detail = shelfDetail(line);
  const expiry = expiryText(line);
  return (
    <li>
      <Link
        href={productStockPath(line.productId)}
        className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-brand md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.2fr)]"
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold break-words text-ink">
            {line.productNameEn}
          </span>
          <span className="block text-xs break-words text-subtle">
            {line.variantNameEn} · <span className="font-mono">{line.sku}</span>
          </span>
        </span>
        <span className="col-start-1 min-w-0 text-xs break-words text-subtle md:col-start-auto md:text-sm">
          {hubName(line, hubs)}
        </span>
        <span className="col-start-2 row-span-2 row-start-1 flex flex-col items-end gap-1 text-right md:col-start-auto md:row-span-1 md:row-start-auto">
          <span className="flex flex-wrap items-center justify-end gap-2">
            {line.isOnSale ? (
              <LevelPill line={line} />
            ) : (
              <Pill tone="quiet">{LINE_COPY.notOnSale}</Pill>
            )}
            <span className="text-sm font-semibold whitespace-nowrap text-ink">
              {fill(LINE_COPY.toSell, { count: formatCount(line.quantityAvailable) })}
            </span>
          </span>
          {expiry ? (
            <span
              className={`text-xs whitespace-nowrap ${line.quantityExpired > 0 ? 'font-semibold text-red-800' : 'text-subtle'}`}
            >
              {expiry}
            </span>
          ) : null}
        </span>
        {detail ? (
          <span className="col-span-full text-xs text-subtle md:text-right">{detail}</span>
        ) : null}
      </Link>
    </li>
  );
}

function Filters({ query, hubs }: { query: StockListQuery; hubs: Hub[] }) {
  return (
    <form
      action={ADMIN_STOCK_PATH}
      method="get"
      role="search"
      className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-end"
    >
      {query.show ? <input type="hidden" name="show" value={query.show} /> : null}
      <div>
        <label htmlFor="stock-search" className="mb-1.5 block text-sm font-semibold text-ink">
          {STOCK_COPY.searchLabel}
        </label>
        <input
          id="stock-search"
          name="search"
          type="search"
          defaultValue={query.search ?? ''}
          maxLength={STOCK_SEARCH_MAX_LENGTH}
          aria-describedby="stock-search-hint"
          className={`${INPUT} px-4`}
        />
      </div>
      <div>
        <label htmlFor="stock-hub" className="mb-1.5 block text-sm font-semibold text-ink">
          {STOCK_COPY.hubFilter}
        </label>
        <select
          id="stock-hub"
          name="hub"
          defaultValue={query.hub ?? ''}
          className={`${INPUT} px-3`}
        >
          <option value="">{STOCK_COPY.allHubs}</option>
          {hubs.map((hub) => (
            <option key={hub.id} value={hub.id}>
              {hub.isActive ? hub.nameEn : fill(STOCK_COPY.closedHub, { name: hub.nameEn })}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
      >
        <Search aria-hidden="true" size={16} />
        {STOCK_COPY.searchSubmit}
      </button>
      <p id="stock-search-hint" className="text-xs text-subtle sm:col-span-3">
        {STOCK_COPY.searchHint}
      </p>
    </form>
  );
}

function ShowFilter({ query }: { query: StockListQuery }) {
  return (
    <div className="space-y-2">
      <nav aria-label={STOCK_COPY.showFilter}>
        <ul className="flex flex-wrap gap-2">
          {[undefined, ...STOCK_FILTERS].map((show) => {
            const current = query.show === show;
            return (
              <li key={show ?? 'all'}>
                <Link
                  href={stockHref({ ...query, page: 1, show })}
                  aria-current={current ? 'page' : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                    current
                      ? 'border-brand bg-brand text-white'
                      : 'border-border bg-white text-ink hover:border-brand hover:text-brand'
                  }`}
                >
                  {show ? STOCK_FILTER_LABELS[show] : STOCK_COPY.all}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {query.show ? (
        <p className="text-xs text-subtle">{STOCK_COPY.filterHints[query.show]}</p>
      ) : null}
    </div>
  );
}

/** Why the list is empty. The filters' own sentences speak of every hub and product. */
const emptyMessage = ({ show, hub, search }: StockListQuery): string => {
  if (search || hub) {
    return STOCK_COPY.emptySearch;
  }
  return show ? STOCK_COPY.emptyFilter[show] : STOCK_COPY.emptyAll;
};

function Results({
  query,
  result,
  hubs,
}: {
  query: StockListQuery;
  result: Loaded<Paged<StockLine>>;
  hubs: Hub[];
}) {
  if (!result.ok) {
    return <LoadFailed message={STOCK_COPY.loadError} retryHref={stockHref(query)} />;
  }
  const { items, meta } = result.data;
  if (items.length === 0) {
    return (
      <EmptyList
        message={emptyMessage(query)}
        firstPageHref={meta.totalItems > 0 ? stockHref({ ...query, page: 1 }) : undefined}
      />
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-1.5">
        {items.map((line) => (
          <StockRow key={`${line.variantId}-${line.warehouseId}`} line={line} hubs={hubs} />
        ))}
      </ul>
      <Pagination page={query.page} meta={meta} hrefOf={(page) => stockHref({ ...query, page })} />
    </div>
  );
}

/** Every pack at every hub that has stocked it: search, hub and level filters, twenty a page. */
export function StockView({
  query,
  result,
  hubs,
}: {
  query: StockListQuery;
  result: Loaded<Paged<StockLine>>;
  hubs: Hub[];
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{STOCK_COPY.title}</h1>
          {result.ok ? (
            <p className="text-sm text-subtle">
              {countLabel(STOCK_COPY.count, result.data.meta.totalItems)}
            </p>
          ) : null}
        </div>
        <ReceiveLink />
      </div>
      <StockTabs current="stock" />
      <Filters query={query} hubs={hubs} />
      <ShowFilter query={query} />
      <Results query={query} result={result} hubs={hubs} />
    </div>
  );
}
