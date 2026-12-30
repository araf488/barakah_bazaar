'use client';

import { LoaderCircle } from 'lucide-react';
import { useLinkStatus } from 'next/link';

import { SECTION_COPY } from '../../../lib/admin/dashboard/copy';

/** Shows inside a link of the overview while what it opens is on its way; takes no room of its own. */
export function RangePending() {
  const { pending } = useLinkStatus();
  return (
    <span role="status" className="absolute end-1 top-1">
      {pending ? (
        <>
          <LoaderCircle aria-hidden="true" size={12} className="animate-spin" />
          <span className="sr-only">{SECTION_COPY.loading}</span>
        </>
      ) : null}
    </span>
  );
}
