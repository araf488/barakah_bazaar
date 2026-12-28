import { formatCount } from '@barakah/ui';
import Link from 'next/link';

import { productPath } from '../../../lib/admin/catalog/query';
import type { CatalogReport } from '../../../lib/admin/dashboard/api';
import { NOT_SELLING_COPY, SECTION_COPY } from '../../../lib/admin/dashboard/copy';
import { fill } from '../../../lib/admin/plural';
import { DashboardCard } from './DashboardCard';

/** Stock that nobody is buying, the most of it first. */
export function NotSellingCard({ report: { notSelling } }: { report: CatalogReport }) {
  const shown = notSelling.items.length;
  if (shown === 0) {
    return (
      <DashboardCard title={NOT_SELLING_COPY.title}>
        <p className="text-sm text-subtle">{NOT_SELLING_COPY.empty}</p>
      </DashboardCard>
    );
  }
  return (
    <DashboardCard title={NOT_SELLING_COPY.title}>
      <p className="text-sm text-subtle">{NOT_SELLING_COPY.caption}</p>
      <ul className="mt-1 grid gap-x-8 sm:grid-cols-2">
        {notSelling.items.map(({ productId, name, available }) => (
          <li key={productId} className="min-w-0 border-b border-border">
            <Link
              href={productPath(productId)}
              className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm underline-offset-4 hover:underline"
            >
              <span className="min-w-0 font-medium break-words text-ink">{name}</span>
              <span className="shrink-0 text-subtle tabular-nums">
                {fill(NOT_SELLING_COPY.inStock, { count: formatCount(available) })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {notSelling.total > shown ? (
        <p className="pt-3 text-sm text-subtle">
          {fill(SECTION_COPY.showing, { shown, total: notSelling.total })}
        </p>
      ) : null}
    </DashboardCard>
  );
}
