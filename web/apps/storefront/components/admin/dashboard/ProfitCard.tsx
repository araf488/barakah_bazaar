import type { ProfitReport } from '../../../lib/admin/dashboard/api';
import { PROFIT_COPY, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import { formatPercent, formatTaka } from '../../../lib/admin/dashboard/format';
import { fill } from '../../../lib/admin/plural';

const ALL = 100;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="text-subtle">{label}</dt>
      <dd className="text-ink tabular-nums">{value}</dd>
    </div>
  );
}

/** What the delivered goods earned over what they cost, and how far to trust the figure. */
export function ProfitCard({ report }: { report: ProfitReport }) {
  const { coveragePercent, revenuePoysha, costPoysha, profitPoysha } = report;
  if (coveragePercent === null) {
    return (
      <p className="text-sm text-subtle">
        {fill(PROFIT_COPY.empty, { during: RANGE_COPY[report.period.range].during })}
      </p>
    );
  }
  // With no cost at all, "profit" would only be the sales again.
  if (coveragePercent === 0) {
    return <p className="text-sm text-subtle">{PROFIT_COPY.noCosts}</p>;
  }
  return (
    <>
      <dl className="space-y-2">
        <Row label={PROFIT_COPY.revenue} value={formatTaka(revenuePoysha)} />
        <Row label={PROFIT_COPY.cost} value={formatTaka(-costPoysha)} />
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-border pt-2">
          <dt className="text-sm font-semibold text-ink">
            {profitPoysha < 0 ? PROFIT_COPY.loss : PROFIT_COPY.profit}
          </dt>
          <dd className="font-display text-2xl font-semibold text-ink">
            {formatTaka(profitPoysha)}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-ink">
        {coveragePercent === ALL
          ? PROFIT_COPY.covered
          : fill(PROFIT_COPY.partly, { coverage: formatPercent(coveragePercent) })}
      </p>
      <p className="mt-1 text-sm text-subtle">{PROFIT_COPY.caption}</p>
    </>
  );
}
