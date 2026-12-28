import { formatCount } from '@barakah/ui';

import type { Sales } from '../../../lib/admin/dashboard/api';
import { AREAS_COPY, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import { fill } from '../../../lib/admin/plural';
import { BarList } from './charts/BarList';
import { DashboardCard } from './DashboardCard';

/** Where the period's orders go, most first. */
export function AreasCard({ sales: { areas, period } }: { sales: Sales }) {
  return (
    <DashboardCard title={AREAS_COPY.title}>
      {areas.length === 0 ? (
        <p className="text-sm text-subtle">{RANGE_COPY[period.range].empty}</p>
      ) : (
        <BarList
          items={areas.map(({ upazila, district, orders }) => ({
            key: `${district}/${upazila}`,
            label: fill(AREAS_COPY.area, { upazila, district }),
            value: orders,
            valueLabel: formatCount(orders),
          }))}
        />
      )}
    </DashboardCard>
  );
}
