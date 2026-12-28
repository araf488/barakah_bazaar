import Link from 'next/link';

import type { Security } from '../../../lib/admin/dashboard/api';
import { SECURITY_COPY, SECURITY_LABELS } from '../../../lib/admin/dashboard/copy';
import { type DashboardRange, feedHref } from '../../../lib/admin/dashboard/query';

const COUNTS = Object.keys(SECURITY_LABELS) as (keyof Security)[];

/** What to watch in staff sign-ins. Anything that happened stands out from the zeros. */
export function SecurityCard({ security, range }: { security: Security; range: DashboardRange }) {
  return (
    <>
      <dl className="space-y-2 text-sm">
        {COUNTS.map((key) => (
          <div key={key} className="flex items-baseline justify-between gap-4">
            <dt className={security[key] > 0 ? 'text-ink' : 'text-subtle'}>
              {SECURITY_LABELS[key]}
            </dt>
            <dd
              className={`tabular-nums ${security[key] > 0 ? 'font-semibold text-ink' : 'text-subtle'}`}
            >
              {security[key]}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-subtle">{SECURITY_COPY.caption}</p>
      <Link
        href={feedHref(range, { kind: 'sign-in' })}
        prefetch={false}
        className="mt-1 -mb-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-4 hover:underline"
      >
        {SECURITY_COPY.view}
      </Link>
    </>
  );
}
