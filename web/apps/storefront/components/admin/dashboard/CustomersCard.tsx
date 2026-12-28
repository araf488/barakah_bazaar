import type { CustomerReport } from '../../../lib/admin/dashboard/api';
import { CUSTOMERS_COPY, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import { formatTaka } from '../../../lib/admin/dashboard/format';
import { countLabel, fill } from '../../../lib/admin/plural';
import { SplitBar } from './charts/SplitBar';

function Buyers({
  report: { firstTime, returning, repeatRate, period },
}: {
  report: CustomerReport;
}) {
  if (repeatRate === null) {
    return (
      <p className="text-sm text-subtle">
        {fill(CUSTOMERS_COPY.empty, { during: RANGE_COPY[period.range].during })}
      </p>
    );
  }
  return (
    <SplitBar
      parts={[
        {
          key: 'firstTime',
          label: CUSTOMERS_COPY.firstTime,
          value: firstTime,
          detail: countLabel(CUSTOMERS_COPY.customers, firstTime),
          colour: 'bg-chart-green',
        },
        {
          key: 'returning',
          label: CUSTOMERS_COPY.returning,
          value: returning,
          detail: countLabel(CUSTOMERS_COPY.customers, returning),
          colour: 'bg-chart-gold',
        },
      ]}
    />
  );
}

/** First-time against returning customers, and carts left behind. */
export function CustomersCard({ report }: { report: CustomerReport }) {
  const { count, valuePoysha } = report.abandonedCarts;
  return (
    <>
      <Buyers report={report} />
      <div className="mt-4 border-t border-border pt-3 text-sm">
        <h4 className="font-semibold text-ink">{CUSTOMERS_COPY.cartsTitle}</h4>
        <p className="mt-1 text-ink">
          {count === 0
            ? CUSTOMERS_COPY.noCarts
            : fill(countLabel(CUSTOMERS_COPY.carts, count), { value: formatTaka(valuePoysha) })}
        </p>
        <p className="text-subtle">{CUSTOMERS_COPY.cartsCaption}</p>
      </div>
    </>
  );
}
