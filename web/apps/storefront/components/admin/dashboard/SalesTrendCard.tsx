import { formatCount, formatPoysha, POYSHA_PER_TAKA } from '@barakah/ui';

import type { Sales, TrendPoint } from '../../../lib/admin/dashboard/api';
import { CHART_COPY, RANGE_COPY, SALES_COPY, TREND_COPY } from '../../../lib/admin/dashboard/copy';
import {
  formatCompactCount,
  formatCompactTaka,
  formatTaka,
  formatTrendKey,
} from '../../../lib/admin/dashboard/format';
import { fill } from '../../../lib/admin/plural';
import { type ChartRow, ChartTable } from './charts/ChartTable';
import { TrendChart, type TrendStep } from './charts/TrendChart';
import { DashboardCard } from './DashboardCard';

/** Sales for a role that sees money, orders for one that does not. */
const stepsOf = ({ trend, period: { bucket } }: Sales, money: boolean): TrendStep[] =>
  trend.map((point, index) => {
    const step = formatTrendKey(bucket, point.key);
    const previousStep = formatTrendKey(bucket, point.previousKey);
    // The period runs up to now, so its last step is unfinished, and so is the one it is set against.
    const isLast = index === trend.length - 1;
    return {
      key: point.key,
      axisLabel: step,
      label: isLast ? fill(CHART_COPY.soFar, { step }) : step,
      previousLabel:
        bucket === 'hour' ? `${RANGE_COPY.today.previous}, ${previousStep}` : previousStep,
      value: money ? (point.salesPoysha ?? 0) : point.orders,
      previousValue: money ? (point.previousSalesPoysha ?? 0) : point.previousOrders,
    };
  });

const valuesOf = (orders: number, poysha: number | undefined, money: boolean): string[] =>
  money ? [formatPoysha(poysha ?? 0), formatCount(orders)] : [formatCount(orders)];

const rowOf = (step: TrendStep, point: TrendPoint, money: boolean): ChartRow => ({
  key: point.key,
  cells: [
    step.label,
    ...valuesOf(point.orders, point.salesPoysha, money),
    step.previousLabel,
    ...valuesOf(point.previousOrders, point.previousSalesPoysha, money),
  ],
});

/** The period step by step over the period before it. */
export function SalesTrendCard({ sales }: { sales: Sales }) {
  const { trend, period, salesPoysha } = sales;
  const money = salesPoysha !== undefined;
  const range = RANGE_COPY[period.range];
  const title = (money ? TREND_COPY.salesTitle : TREND_COPY.ordersTitle)[period.bucket];
  if (trend.every((point) => point.orders + point.previousOrders === 0)) {
    return (
      <DashboardCard title={title}>
        <p className="text-sm text-subtle">{range.empty}</p>
      </DashboardCard>
    );
  }
  const steps = stepsOf(sales, money);
  const measures = money ? [SALES_COPY.sales, SALES_COPY.orders] : [SALES_COPY.orders];

  return (
    <DashboardCard title={title}>
      {sales.orders.current === 0 ? (
        <p className="mb-3 text-sm text-subtle">{range.empty}</p>
      ) : null}
      <TrendChart
        steps={steps}
        names={range}
        lastStep={TREND_COPY.lastStep[period.bucket]}
        unit={money ? POYSHA_PER_TAKA : 1}
        formatTick={money ? formatCompactTaka : formatCompactCount}
        formatValue={money ? formatTaka : formatCount}
      />
      <ChartTable
        caption={title}
        columns={[
          TREND_COPY.step[period.bucket],
          ...measures,
          TREND_COPY.compared,
          ...measures.map((measure) => `${measure}, ${range.previous.toLowerCase()}`),
        ]}
        rows={trend.flatMap((point, index) => {
          const step = steps[index];
          return step ? [rowOf(step, point, money)] : [];
        })}
      />
    </DashboardCard>
  );
}
