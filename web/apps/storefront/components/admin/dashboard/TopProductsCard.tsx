import Link from 'next/link';

import { productPath } from '../../../lib/admin/catalog/query';
import type { CatalogReport, TopProduct } from '../../../lib/admin/dashboard/api';
import { CATALOG_COPY, RANGE_COPY, TOP_PRODUCTS_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTaka } from '../../../lib/admin/dashboard/format';
import { countLabel, fill } from '../../../lib/admin/plural';
import { Change } from './Change';
import { DashboardCard } from './DashboardCard';

function ProductRow({ product: { productId, name, units, salesPoysha } }: { product: TopProduct }) {
  return (
    <li>
      <Link
        href={productPath(productId)}
        className="group flex min-h-11 items-start justify-between gap-4 py-2.5 text-sm"
      >
        <span className="min-w-0">
          <span className="block font-medium break-words text-ink underline-offset-4 group-hover:underline">
            {name}
          </span>
          <span className="block text-subtle tabular-nums">
            {fill(TOP_PRODUCTS_COPY.unitsBefore, {
              units: countLabel(CATALOG_COPY.units, units.current),
              previous: units.previous,
            })}
          </span>
        </span>
        <span className="shrink-0 text-end tabular-nums">
          <span className="block font-semibold text-ink">{formatTaka(salesPoysha.current)}</span>
          <span className="block text-subtle">
            <Change metric={salesPoysha} format={formatTaka} />
          </span>
        </span>
      </Link>
    </li>
  );
}

/** The products that brought in the most. Every role that sees this card can open them. */
export function TopProductsCard({ report }: { report: CatalogReport }) {
  return (
    <DashboardCard title={TOP_PRODUCTS_COPY.title}>
      {report.topProducts.length === 0 ? (
        <p className="text-sm text-subtle">
          {fill(TOP_PRODUCTS_COPY.empty, { during: RANGE_COPY[report.period.range].during })}
        </p>
      ) : (
        <>
          <p className="text-sm text-subtle">{TOP_PRODUCTS_COPY.caption}</p>
          <ol className="mt-1 divide-y divide-border">
            {report.topProducts.map((product) => (
              <ProductRow key={product.productId} product={product} />
            ))}
          </ol>
        </>
      )}
    </DashboardCard>
  );
}
