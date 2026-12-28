import type { CatalogReport } from '../../../lib/admin/dashboard/api';
import { CATEGORIES_COPY, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTaka } from '../../../lib/admin/dashboard/format';
import { fill } from '../../../lib/admin/plural';
import { BarList } from './charts/BarList';
import { DashboardCard } from './DashboardCard';

/** The categories that brought in the most. */
export function CategoriesCard({ report }: { report: CatalogReport }) {
  return (
    <DashboardCard title={CATEGORIES_COPY.title}>
      {report.categories.length === 0 ? (
        <p className="text-sm text-subtle">
          {fill(CATEGORIES_COPY.empty, { during: RANGE_COPY[report.period.range].during })}
        </p>
      ) : (
        <BarList
          items={report.categories.map(({ categoryId, name, salesPoysha }) => ({
            key: categoryId,
            label: name,
            value: salesPoysha,
            valueLabel: formatTaka(salesPoysha),
          }))}
        />
      )}
    </DashboardCard>
  );
}
