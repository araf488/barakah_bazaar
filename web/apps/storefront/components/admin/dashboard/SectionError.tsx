import Link from 'next/link';

import { SECTION_COPY } from '../../../lib/admin/dashboard/copy';
import { fill } from '../../../lib/admin/plural';
import { QUIET_BUTTON } from '../fields';

/** One card that could not load. The rest of the page stands; the link draws it all again. */
export function SectionError({ what, retryHref }: { what: string; retryHref: string }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink"
    >
      <p>{fill(SECTION_COPY.error, { what })}</p>
      <Link href={retryHref} prefetch={false} scroll={false} className={QUIET_BUTTON}>
        {SECTION_COPY.retry}
      </Link>
    </div>
  );
}
