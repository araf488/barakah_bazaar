import { ArrowDown, ArrowUp } from 'lucide-react';

import type { Metric } from '../../../lib/admin/dashboard/api';
import { SALES_COPY } from '../../../lib/admin/dashboard/copy';
import { formatPercent } from '../../../lib/admin/dashboard/format';
import { fill } from '../../../lib/admin/plural';

/** A change against the period before, coloured by whether it is good news. */
export function Change({ metric, format }: { metric: Metric; format: (value: number) => string }) {
  const { changePercent } = metric;
  if (changePercent === null) {
    return SALES_COPY.noneBefore;
  }
  if (metric.current === metric.previous) {
    return SALES_COPY.same;
  }
  const up = metric.current > metric.previous;
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <>
      <span
        className={`font-semibold whitespace-nowrap ${up ? 'text-brand-light' : 'text-red-800'}`}
      >
        <Arrow aria-hidden="true" size={14} className="me-0.5 inline align-[-2px]" />
        <span className="sr-only">{up ? SALES_COPY.up : SALES_COPY.down} </span>
        {formatPercent(Math.abs(changePercent))}
      </span>{' '}
      {fill(SALES_COPY.from, { previous: format(metric.previous) })}
    </>
  );
}
