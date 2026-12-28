import { formatCount } from '@barakah/ui';
import type { ReactNode } from 'react';

import type { Metric, Sales } from '../../../lib/admin/dashboard/api';
import { SALES_COPY } from '../../../lib/admin/dashboard/copy';
import { formatPercent, formatTaka } from '../../../lib/admin/dashboard/format';
import { fill } from '../../../lib/admin/plural';
import { Change } from './Change';

interface Figure {
  label: string;
  value: string;
  change: ReactNode;
}

const countOf = (label: string, metric: Metric): Figure => ({
  label,
  value: formatCount(metric.current),
  change: <Change metric={metric} format={formatCount} />,
});

const averageOf = (average: Metric, orders: Metric): Figure => ({
  label: SALES_COPY.averageOrder,
  value: orders.current === 0 ? SALES_COPY.noOrders : formatTaka(average.current),
  change:
    orders.current === 0 || orders.previous === 0 ? (
      averageBefore(average, orders)
    ) : (
      <Change metric={average} format={formatTaka} />
    ),
});

const averageBefore = (average: Metric, orders: Metric): string =>
  orders.previous === 0
    ? SALES_COPY.noOrdersBefore
    : fill(SALES_COPY.from, { previous: formatTaka(average.previous) });

/** A rate is read against the rate before: a percentage of a percentage only confuses. */
const rateOf = (rate: Metric, orders: Metric): Figure => ({
  label: SALES_COPY.cancellationRate,
  value: orders.current + rate.current === 0 ? SALES_COPY.noOrders : formatPercent(rate.current),
  change:
    orders.previous + rate.previous === 0
      ? SALES_COPY.noOrdersBefore
      : fill(SALES_COPY.from, { previous: formatPercent(rate.previous) }),
});

const figuresOf = (sales: Sales): Figure[] => [
  ...(sales.salesPoysha
    ? [
        {
          label: SALES_COPY.sales,
          value: formatTaka(sales.salesPoysha.current),
          change: <Change metric={sales.salesPoysha} format={formatTaka} />,
        },
      ]
    : []),
  countOf(SALES_COPY.orders, sales.orders),
  ...(sales.averageOrderPoysha ? [averageOf(sales.averageOrderPoysha, sales.orders)] : []),
  rateOf(sales.cancellationRate, sales.orders),
  ...(sales.newCustomers ? [countOf(SALES_COPY.newCustomers, sales.newCustomers)] : []),
];

// Five figures fill two columns, then three, because the first takes the room of two.
const FIVE = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 *:first:col-span-2 lg:*:first:col-span-1';

/** The period's headline figures, each against the period before. */
export function KpiRow({ sales }: { sales: Sales }) {
  const figures = figuresOf(sales);
  return (
    <section
      aria-label={SALES_COPY.keyFigures}
      className="rounded-2xl border border-border bg-white p-4 sm:p-5"
    >
      <dl className={`grid gap-x-6 gap-y-5 ${sales.salesPoysha ? FIVE : 'grid-cols-2'}`}>
        {figures.map((figure) => (
          <div key={figure.label} className="min-w-0">
            <dt className="text-sm text-subtle">{figure.label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold break-words text-ink">
              {figure.value}
            </dd>
            <dd className="mt-1 text-sm text-subtle">{figure.change}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 border-t border-border pt-3 text-sm text-subtle">
        <p className="max-w-prose">
          {sales.salesPoysha ? SALES_COPY.moneyNote : SALES_COPY.ordersNote} {SALES_COPY.rateNote}
        </p>
      </div>
    </section>
  );
}
