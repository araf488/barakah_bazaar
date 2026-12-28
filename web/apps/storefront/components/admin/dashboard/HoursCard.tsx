import { formatCount } from '@barakah/ui';

import type { Sales } from '../../../lib/admin/dashboard/api';
import {
  HOURS_COPY,
  PAYMENTS_CARD_COPY,
  RANGE_COPY,
  SALES_COPY,
} from '../../../lib/admin/dashboard/copy';
import { formatHour } from '../../../lib/admin/dashboard/format';
import { countLabel, fill } from '../../../lib/admin/plural';
import { ChartTable } from './charts/ChartTable';
import { HourStrip } from './charts/HourStrip';
import { DashboardCard } from './DashboardCard';

/** The one hour with the most orders, or null when it is a tie: naming either would mislead. */
const busiestHour = (hours: readonly number[]): number | null => {
  const most = Math.max(...hours);
  const first = hours.indexOf(most);
  return first === hours.lastIndexOf(most) ? first : null;
};

/** When in the day people order, over the whole period. */
export function HoursCard({ sales: { hours, period } }: { sales: Sales }) {
  if (hours.every((count) => count === 0)) {
    return (
      <DashboardCard title={HOURS_COPY.title}>
        <p className="text-sm text-subtle">{RANGE_COPY[period.range].empty}</p>
      </DashboardCard>
    );
  }
  const busiest = busiestHour(hours);
  return (
    <DashboardCard title={HOURS_COPY.title}>
      {busiest === null ? null : (
        <p className="mb-4 text-sm text-subtle">
          {fill(HOURS_COPY.busiest, { from: formatHour(busiest), to: formatHour(busiest + 1) })}
        </p>
      )}
      <HourStrip
        hours={hours}
        formatValue={(count) => countLabel(PAYMENTS_CARD_COPY.orders, count)}
      />
      <ChartTable
        caption={HOURS_COPY.title}
        columns={[HOURS_COPY.hour, SALES_COPY.orders]}
        rows={hours.map((count, hour) => ({
          key: String(hour),
          cells: [formatHour(hour), formatCount(count)],
        }))}
      />
    </DashboardCard>
  );
}
