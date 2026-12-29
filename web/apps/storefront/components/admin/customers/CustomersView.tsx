import { Plus } from 'lucide-react';
import Link from 'next/link';

import type { Customer, CustomerListQuery } from '../../../lib/admin/customers/api';
import { CUSTOMERS_COPY, FILTER_LABELS } from '../../../lib/admin/customers/copy';
import {
  customerPath,
  CUSTOMERS_PATH,
  customersHref,
  NEW_CUSTOMER_PATH,
} from '../../../lib/admin/customers/query';
import { CUSTOMER_FILTERS, CUSTOMER_SEARCH_MAX_LENGTH } from '../../../lib/admin/customers/rules';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel, fill } from '../../../lib/admin/plural';
import type { Paged } from '../../../lib/admin/stock/api';
import { formatOrderDate } from '../../../lib/orders/format';
import { PRIMARY_LINK } from '../fields';
import { FilterChips } from '../FilterChips';
import { Pagination } from '../Pagination';
import { SearchForm } from '../SearchForm';
import { EmptyList, LoadFailed, Pill } from '../stock/parts';

const LOCALE = 'en';

function CustomerRow({ customer }: { customer: Customer }) {
  return (
    <li>
      <Link
        href={customerPath(customer.id)}
        className="grid min-h-11 gap-x-4 gap-y-0.5 rounded-xl border border-border bg-white px-4 py-2.5 transition-colors hover:border-brand sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-center"
      >
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-sm font-semibold break-words text-ink">
              {customer.fullName ?? CUSTOMERS_COPY.noName}
            </span>
            {customer.isActive ? null : <Pill tone="bad">{CUSTOMERS_COPY.disabled}</Pill>}
          </span>
          <span dir="ltr" className="block text-sm break-all text-subtle">
            {customer.email}
          </span>
        </span>
        <span dir="ltr" className="text-sm text-ink">
          {customer.phone}
        </span>
        <span className="text-xs text-subtle sm:text-right">
          {fill(CUSTOMERS_COPY.joined, { date: formatOrderDate(customer.createdAt, LOCALE) })}
        </span>
      </Link>
    </li>
  );
}

function Results({ query, result }: { query: CustomerListQuery; result: Loaded<Paged<Customer>> }) {
  if (!result.ok) {
    return <LoadFailed message={CUSTOMERS_COPY.loadError} retryHref={customersHref(query)} />;
  }
  const { items, meta } = result.data;
  if (items.length === 0) {
    const isNarrowed = Boolean(query.filter || query.search);
    return (
      <EmptyList
        message={isNarrowed ? CUSTOMERS_COPY.empty : CUSTOMERS_COPY.emptyAll}
        firstPageHref={meta.totalItems > 0 ? customersHref({ ...query, page: 1 }) : undefined}
      />
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-1.5">
        {items.map((customer) => (
          <CustomerRow key={customer.id} customer={customer} />
        ))}
      </ul>
      <Pagination
        page={query.page}
        meta={meta}
        hrefOf={(page) => customersHref({ ...query, page })}
      />
    </div>
  );
}

/** Every customer, newest first: search, account state, pages of twenty. */
export function CustomersView({
  query,
  result,
}: {
  query: CustomerListQuery;
  result: Loaded<Paged<Customer>>;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-3xl font-semibold text-ink">{CUSTOMERS_COPY.title}</h1>
          {result.ok ? (
            <p className="text-sm text-subtle">
              {countLabel(CUSTOMERS_COPY.count, result.data.meta.totalItems)}
            </p>
          ) : null}
        </div>
        <Link href={NEW_CUSTOMER_PATH} className={PRIMARY_LINK}>
          <Plus aria-hidden="true" size={16} />
          {CUSTOMERS_COPY.add}
        </Link>
      </div>
      <SearchForm
        id="customer-search"
        path={CUSTOMERS_PATH}
        label={CUSTOMERS_COPY.searchLabel}
        hint={CUSTOMERS_COPY.searchHint}
        value={query.search}
        maxLength={CUSTOMER_SEARCH_MAX_LENGTH}
        keep={{ name: 'show', value: query.filter }}
        clearHref={customersHref({ page: 1, filter: query.filter })}
      />
      <FilterChips
        label={CUSTOMERS_COPY.filter}
        chips={[undefined, ...CUSTOMER_FILTERS].map((filter) => ({
          label: filter ? FILTER_LABELS[filter] : CUSTOMERS_COPY.all,
          href: customersHref({ page: 1, filter, search: query.search }),
          current: query.filter === filter,
        }))}
      />
      <Results query={query} result={result} />
    </div>
  );
}
