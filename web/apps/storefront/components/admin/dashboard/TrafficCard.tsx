import { formatCount } from '@barakah/ui';

import { GLANCE_COPY, SALES_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTrendKey } from '../../../lib/admin/dashboard/format';
import type { Traffic } from '../../../lib/admin/dashboard/sample';
import { Change } from './Change';
import { ChartTable } from './charts/ChartTable';
import { CHART_COLOURS, type ChartColourName } from './charts/colours';
import { DayLine } from './charts/DayLine';
import { DashboardCard } from './DashboardCard';

const COUNTS: readonly {
  key: 'visitors' | 'registrations' | 'orders';
  label: string;
  colour: ChartColourName;
}[] = [
  { key: 'visitors', label: GLANCE_COPY.visitors, colour: 'teal' },
  { key: 'registrations', label: GLANCE_COPY.registrations, colour: 'plum' },
  { key: 'orders', label: SALES_COPY.orders, colour: 'blue' },
];

/**
 * From looking to buying, day by day. Three charts and not three lines on one: visitors are so many
 * more than orders that the smaller two would lie flat along the bottom.
 */
export function TrafficCard({ traffic }: { traffic: Traffic }) {
  const labels = traffic.keys.map((key) => formatTrendKey('day', key));
  return (
    <DashboardCard title={GLANCE_COPY.trafficTitle}>
      <div className="grid gap-x-6 gap-y-8 md:grid-cols-3">
        {COUNTS.map(({ key, label, colour }) => (
          <div key={key} className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <span
                aria-hidden="true"
                className={`size-2.5 shrink-0 rounded-sm ${CHART_COLOURS[colour].fill}`}
              />
              {label}
            </p>
            <p className="mt-1 font-display text-2xl font-semibold text-ink">
              {formatCount(traffic[key].metric.current)}
            </p>
            <p className="mb-5 text-sm text-subtle">
              <Change metric={traffic[key].metric} format={formatCount} />
            </p>
            <DayLine
              labels={labels}
              values={traffic[key].days}
              colour={colour}
              formatValue={formatCount}
            />
          </div>
        ))}
      </div>
      <ChartTable
        caption={GLANCE_COPY.trafficTitle}
        columns={[GLANCE_COPY.day, ...COUNTS.map(({ label }) => label)]}
        rows={traffic.keys.map((key, index) => ({
          key,
          cells: [
            labels[index] ?? key,
            ...COUNTS.map((count) => formatCount(traffic[count.key].days[index] ?? 0)),
          ],
        }))}
      />
    </DashboardCard>
  );
}
