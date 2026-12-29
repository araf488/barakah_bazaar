import { ChevronLeft, Search } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import type { Loaded } from '../../../lib/admin/orders/api';
import { fill } from '../../../lib/admin/plural';
import type { FoundPack, Hub, ProductStock } from '../../../lib/admin/stock/api';
import { PRODUCT_STOCK_COPY, RECEIVE_COPY, STORAGE_LABELS } from '../../../lib/admin/stock/copy';
import {
  ADMIN_STOCK_PATH,
  productStockPath,
  RECEIVE_PATH,
  receiveHref,
} from '../../../lib/admin/stock/query';
import { PACK_SEARCH_LIMIT, STOCK_SEARCH_MAX_LENGTH } from '../../../lib/admin/stock/rules';
import { QUIET_BUTTON } from '../fields';
import { LoadFailed } from './parts';
import { ReceiveForm } from './ReceiveForm';

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <Link
          href={ADMIN_STOCK_PATH}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-subtle underline-offset-4 hover:text-brand hover:underline"
        >
          <ChevronLeft aria-hidden="true" size={16} />
          {PRODUCT_STOCK_COPY.back}
        </Link>
        <h1 className="font-display text-3xl font-semibold text-ink">{RECEIVE_COPY.title}</h1>
      </div>
      {children}
    </div>
  );
}

function FoundPacks({ search, result }: { search: string; result: Loaded<FoundPack[]> }) {
  if (!result.ok) {
    return <LoadFailed message={RECEIVE_COPY.searchError} retryHref={receiveHref({ search })} />;
  }
  if (result.data.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center text-sm text-subtle">
        {RECEIVE_COPY.none}
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <ul className="space-y-1.5">
        {result.data.map((pack) => (
          <li key={pack.variantId}>
            <Link
              href={receiveHref({ product: pack.productId, pack: pack.variantId })}
              className="block min-h-11 rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-brand"
            >
              <span className="block text-sm font-semibold break-words text-ink">
                {pack.productNameEn}
              </span>
              <span className="block text-xs break-words text-subtle">
                {pack.variantNameEn} · <span className="font-mono">{pack.sku}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {result.data.length >= PACK_SEARCH_LIMIT ? (
        <p className="text-sm text-subtle">
          {fill(RECEIVE_COPY.more, { count: PACK_SEARCH_LIMIT })}
        </p>
      ) : null}
    </div>
  );
}

/** The first step of a delivery: finding what arrived. */
export function ReceiveSearchView({
  search,
  result,
}: {
  search?: string | undefined;
  /** Null until something has been searched for. */
  result: Loaded<FoundPack[]> | null;
}) {
  return (
    <Frame>
      <form
        action={RECEIVE_PATH}
        method="get"
        role="search"
        className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
      >
        <div>
          <label htmlFor="pack-search" className="mb-1.5 block text-sm font-semibold text-ink">
            {RECEIVE_COPY.searchLabel}
          </label>
          <input
            id="pack-search"
            name="search"
            type="search"
            defaultValue={search ?? ''}
            maxLength={STOCK_SEARCH_MAX_LENGTH}
            aria-describedby="pack-search-hint"
            className="min-h-11 w-full rounded-xl border border-border bg-white px-4 text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
        >
          <Search aria-hidden="true" size={16} />
          {RECEIVE_COPY.search}
        </button>
        <p id="pack-search-hint" className="text-xs text-subtle sm:col-span-2">
          {RECEIVE_COPY.searchHint}
        </p>
      </form>
      {result ? <FoundPacks search={search ?? ''} result={result} /> : null}
    </Frame>
  );
}

/** The form, or why nothing can be received for this product. */
function DeliveryForm({
  product,
  pack,
  hubs,
}: {
  product: ProductStock;
  pack?: string | undefined;
  hubs: Loaded<Hub[]>;
}) {
  if (!hubs.ok) {
    const retryHref = receiveHref({ product: product.productId, pack });
    return <LoadFailed message={RECEIVE_COPY.hubsError} retryHref={retryHref} />;
  }
  const packs = product.variants.filter(({ isActive }) => isActive);
  if (packs.length === 0) {
    return <p className="text-sm text-ink">{RECEIVE_COPY.noPacks}</p>;
  }
  const { storageType } = product;
  const able = hubs.data.filter((hub) => hub.isActive && hub.storageTypes.includes(storageType));
  if (able.length === 0) {
    return (
      <p className="text-sm text-ink">
        {fill(RECEIVE_COPY.noHub, { storage: STORAGE_LABELS[storageType] })}
      </p>
    );
  }
  return <ReceiveForm packs={packs} pack={pack} hubs={able} isPerishable={product.isPerishable} />;
}

/** The second step: how many of one product arrived, where, and when they expire. */
export function ReceiveProductView({
  product,
  pack,
  hubs,
}: {
  product: ProductStock;
  pack?: string | undefined;
  hubs: Loaded<Hub[]>;
}) {
  return (
    <Frame>
      <section
        aria-labelledby="receive-product"
        className="space-y-5 rounded-2xl border border-border bg-white p-5"
      >
        <h2
          id="receive-product"
          className="font-display text-xl font-semibold break-words text-ink"
        >
          {product.nameEn}
        </h2>
        <DeliveryForm product={product} pack={pack} hubs={hubs} />
      </section>
      <div className="flex flex-wrap gap-2">
        <Link href={RECEIVE_PATH} className={QUIET_BUTTON}>
          {RECEIVE_COPY.another}
        </Link>
        <Link href={productStockPath(product.productId)} className={QUIET_BUTTON}>
          {RECEIVE_COPY.seeStock}
        </Link>
      </div>
    </Frame>
  );
}
