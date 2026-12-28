import Link from 'next/link';

import { BUSINESS_COPY, RANGE_COPY } from '../../../lib/admin/dashboard/copy';
import {
  DASHBOARD_RANGES,
  type DashboardRange,
  type FeedQuery,
  overviewHref,
} from '../../../lib/admin/dashboard/query';
import { RangePending } from './RangePending';

const LINK =
  'relative inline-flex min-h-11 items-center justify-center rounded-lg px-2 text-sm font-semibold whitespace-nowrap transition-colors sm:px-4';

interface RangePickerProps {
  range: DashboardRange;
  /** What the activity feed shows, which a change of period leaves alone. */
  feed?: FeedQuery;
}

/** Which period the business half reports on. Links, so a period can be shared and gone back to. */
export function RangePicker({ range, feed }: RangePickerProps) {
  return (
    <nav aria-label={BUSINESS_COPY.period} className="w-full sm:w-auto">
      <ul className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-white p-1">
        {DASHBOARD_RANGES.map((option) => (
          <li key={option} className="grid">
            <Link
              href={overviewHref(option, feed)}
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
