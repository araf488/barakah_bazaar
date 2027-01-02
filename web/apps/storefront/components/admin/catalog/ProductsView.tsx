import { formatPoysha } from '@barakah/ui';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import Link from 'next/link';

import type {
  AdminCategory,
  AdminProductSummary,
  ProductListQuery,
  ProductPage,
} from '../../../lib/admin/catalog/api';
import { CATALOG_COPY, LISTING_STATUS_LABELS } from '../../../lib/admin/catalog/copy';
import { CATALOG_PATHS, productPath, productsHref } from '../../../lib/admin/catalog/query';
import { CATALOG_SEARCH_MAX_LENGTH, LISTING_STATUSES } from '../../../lib/admin/catalog/rules';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel } from '../../../lib/admin/plural';
import { QUIET_BUTTON } from '../fields';
import { CatalogTabs } from './CatalogTabs';
import { ListingStatusPill } from './ListingStatusPill';

const LOCALE = 'en';
const INPUT =
  'min-h-11 w-full rounded-xl border border-border bg-white text-base text-ink focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand/30';

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

function ProductRow({ product }: { product: AdminProductSummary }) {
  return (
    <li>
      <Link
        href={productPath(product.id)}
        className="grid min-h-11 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-white px-3 py-2.5 transition-colors hover:border-brand sm:grid-cols-[3rem_minmax(0,1.6fr)_minmax(0,1fr)_auto_auto]"
      >
        <span className="block size-12 overflow-hidden rounded-lg bg-warm">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt=""
              width={48}
              height={48}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : null}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">{product.nameEn}</span>
          <span lang="bn" className="block truncate text-xs text-subtle">
            {product.nameBn}
          </span>
        </span>
        <span className="hidden min-w-0 text-xs text-subtle sm:block">
          <span className="block truncate">{product.categoryNameEn}</span>
          <span className="block">
            {product.variantCount > 0
              ? countLabel(CATALOG_COPY.variants, product.variantCount)
              : CATALOG_COPY.noVariants}
          </span>
        </span>
        <span className="hidden text-right text-sm font-semibold text-ink sm:block">
          {product.fromPricePoysha === null
            ? '—'
            : fill(CATALOG_COPY.fromPrice, {
                price: formatPoysha(product.fromPricePoysha, LOCALE),
              })}
        </span>
        <span className="justify-self-end">
          <ListingStatusPill status={product.status} />
        </span>
      </Link>
    </li>
  );
}

function Filters({ query, categories }: { query: ProductListQuery; categories: AdminCategory[] }) {
  return (
    <form
      action={CATALOG_PATHS.products}
      method="get"
      role="search"
      className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-end"
    >
      {query.status ? <input type="hidden" name="status" value={query.status} /> : null}
      <div>
        <label htmlFor="product-search" className="mb-1.5 block text-sm font-semibold text-ink">
          {CATALOG_COPY.searchLabel}
        </label>
        <input
          id="product-search"
          name="search"
          type="search"
          defaultValue={query.search ?? ''}
          maxLength={CATALOG_SEARCH_MAX_LENGTH}
          aria-describedby="product-search-hint"
          className={`${INPUT} px-4`}
        />
      </div>
      <div>
        <label htmlFor="product-category" className="mb-1.5 block text-sm font-semibold text-ink">
          {CATALOG_COPY.categoryFilter}
        </label>
        <select
          id="product-category"
          name="categoryId"
          defaultValue={query.categoryId ?? ''}
          className={`${INPUT} px-3`}
        >
          <option value="">{CATALOG_COPY.allCategories}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.nameEn}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
      >
        <Search aria-hidden="true" size={16} />
        {CATALOG_COPY.searchSubmit}
      </button>
      <p id="product-search-hint" className="text-xs text-subtle sm:col-span-3">
        {CATALOG_COPY.searchHint}
      </p>
    </form>
  );
}

function StatusFilter({ query }: { query: ProductListQuery }) {
  return (
    <nav aria-label={CATALOG_COPY.statusFilter}>
      <ul className="flex flex-wrap gap-2">
        {[undefined, ...LISTING_STATUSES].map((status) => {
          const current = query.status === status;
          return (
            <li key={status ?? 'all'}>
              <Link
                href={productsHref({ ...query, page: 1, status })}
                aria-current={current ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                  current
                    ? 'border-brand bg-brand text-white'
                    : 'border-border bg-white text-ink hover:border-brand hover:text-brand'
                }`}
              >
                {status ? LISTING_STATUS_LABELS[status] : CATALOG_COPY.allStatuses}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Pagination({ query, page }: { query: ProductListQuery; page: ProductPage }) {
  const { totalPages, hasNextPage } = page.meta;
  if (totalPages <= 1) {
    return null;
  }
  const label = fill(CATALOG_COPY.pageOf, { page: query.page, pages: totalPages });
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-subtle">{label}</p>
      <div className="flex gap-2">
        {query.page > 1 ? (
          <Link href={productsHref({ ...query, page: query.page - 1 })} className={QUIET_BUTTON}>
            <ChevronLeft aria-hidden="true" size={16} />
            {CATALOG_COPY.previous}
          </Link>
        ) : null}
        {hasNextPage ? (
          <Link href={productsHref({ ...query, page: query.page + 1 })} className={QUIET_BUTTON}>
            {CATALOG_COPY.next}
            <ChevronRight aria-hidden="true" size={16} />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

function Results({ query, result }: { query: ProductListQuery; result: Loaded<ProductPage> }) {
  if (!result.ok) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-ink"
      >
        <p>{CATALOG_COPY.loadError}</p>
        <Link href={productsHref(query)} className={`${QUIET_BUTTON} mt-4`}>
          {CATALOG_COPY.retry}
        </Link>
      </div>
    );
  }
  if (result.data.items.length === 0) {
    const filtered = Boolean(query.status || query.search || query.categoryId);
    return (
      <p className="rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center text-sm text-subtle">
        {filtered ? CATALOG_COPY.empty : CATALOG_COPY.emptyAll}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-1.5">
        {result.data.items.map((product) => (
          <ProductRow key={product.id} product={product} />
        ))}
      </ul>
      <Pagination query={query} page={result.data} />
    </div>
  );
}

/** Every product, whatever its status: search, category and status filters, twenty a page. */
export function ProductsView({
  query,
  result,
  categories,
}: {
  query: ProductListQuery;
  result: Loaded<ProductPage>;
  categories: AdminCategory[];
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{CATALOG_COPY.title}</h1>
          {result.ok ? (
            <p className="text-sm text-subtle">
              {countLabel(CATALOG_COPY.count, result.data.meta.totalItems)}
            </p>
          ) : null}
        </div>
        <Link
          href={CATALOG_PATHS.newProduct}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-light"
        >
          <Plus aria-hidden="true" size={16} />
          {CATALOG_COPY.newProduct}
        </Link>
      </div>
      <CatalogTabs current="products" />
      <Filters query={query} categories={categories} />
      <StatusFilter query={query} />
      <Results query={query} result={result} />
    </div>
  );
}
