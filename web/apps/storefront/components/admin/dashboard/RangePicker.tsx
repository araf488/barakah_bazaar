import Link from 'next/link';

import { PERIOD_LABEL, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import {
  DASHBOARD_RANGES,
  type DashboardRange,
  overviewHref,
  type OverviewTab,
} from '../../../lib/admin/dashboard/query';
import { RangePending } from './RangePending';

const LINK =
  'relative inline-flex min-h-11 items-center justify-center rounded-lg px-2 text-sm font-semibold whitespace-nowrap transition-colors sm:px-4';

interface RangePickerProps {
  /** The open tab, which a change of period leaves open. */
  tab: OverviewTab;
  range: DashboardRange;
}

/** Which period the open tab reports on. Links, so a period can be shared and gone back to. */
export function RangePicker({ tab, range }: RangePickerProps) {
  return (
    <nav aria-label={PERIOD_LABEL} className="w-full sm:w-auto">
      <ul className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-white p-1">
        {DASHBOARD_RANGES.map((option) => (
          <li key={option} className="grid">
            <Link
              href={overviewHref({ tab, range: option })}
              prefetch={false}
              scroll={false}
              aria-current={option === range ? 'true' : undefined}
              className={`${LINK} ${option === range ? 'bg-brand text-white' : 'text-ink hover:bg-warm'}`}
            >
              {RANGE_COPY[option].label}
              <RangePending />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
