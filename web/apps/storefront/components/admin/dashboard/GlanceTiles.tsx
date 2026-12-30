import { formatCount } from '@barakah/ui';
import { type LucideIcon, Receipt, ShoppingBag, UserPlus, Wallet } from 'lucide-react';

import type { Metric } from '../../../lib/admin/dashboard/api';
import { SALES_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTaka } from '../../../lib/admin/dashboard/format';
import type { Glance } from '../../../lib/admin/dashboard/sample';
import { Change } from './Change';
import { CHART_COLOURS, type ChartColourName } from './charts/colours';
import { Sparkline } from './charts/Sparkline';

interface Tile {
  label: string;
  metric: Metric;
  format: (value: number) => string;
  /** Day by day, for the line under the number. */
  days: readonly number[];
  colour: ChartColourName;
  icon: LucideIcon;
}

/** None for a role that sees no money: its counts are all in the charts below. */
const tilesOf = ({ sales, traffic }: Glance): Tile[] => {
  const { trend, orders, salesPoysha, averageOrderPoysha, newCustomers } = sales;
  if (!salesPoysha || !averageOrderPoysha || !newCustomers) {
    return [];
  }
  const money = trend.map((point) => point.salesPoysha ?? 0);
  return [
    {
      label: SALES_COPY.sales,
      metric: salesPoysha,
      format: formatTaka,
      days: money,
      colour: 'green',
      icon: Wallet,
    },
    {
      label: SALES_COPY.orders,
      metric: orders,
      format: formatCount,
      days: traffic.orders.days,
      colour: 'blue',
      icon: ShoppingBag,
    },
    {
      label: SALES_COPY.averageOrder,
      metric: averageOrderPoysha,
      format: formatTaka,
      days: trend.map((point, index) => (money[index] ?? 0) / Math.max(1, point.orders)),
      colour: 'gold',
      icon: Receipt,
    },
    {
      label: SALES_COPY.newCustomers,
      metric: newCustomers,
      format: formatCount,
      days: traffic.registrations.days,
      colour: 'plum',
      icon: UserPlus,
    },
  ];
};

/** The headline figures, each in its own colour with its shape over the period. */
export function GlanceTiles({ glance }: { glance: Glance }) {
  const tiles = tilesOf(glance);
  if (tiles.length === 0) {
    return null;
  }
  return (
    <section aria-label={SALES_COPY.keyFigures}>
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(({ label, metric, format, days, colour, icon: Icon }) => (
          <div
            key={label}
            className={`min-w-0 rounded-2xl p-4 sm:p-5 ${CHART_COLOURS[colour].tint}`}
          >
            <dt className="flex items-center justify-between gap-3 text-sm font-semibold text-ink">
              {label}
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white">
                <Icon aria-hidden="true" size={18} className={CHART_COLOURS[colour].icon} />
              </span>
            </dt>
            <dd className="mt-1 font-display text-3xl font-semibold break-words text-ink">
              {format(metric.current)}
            </dd>
            <dd className="mt-1 text-sm text-ink">
              <Change metric={metric} format={format} />
            </dd>
            <dd className="mt-3">
              <Sparkline values={days} colour={colour} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
