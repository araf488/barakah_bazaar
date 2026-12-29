import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { PAGING_COPY } from '../../lib/admin/paging';
import { fill } from '../../lib/admin/plural';
import { QUIET_BUTTON } from './fields';

/**
 * Previous and next for a list, or nothing when it fits on one page. `label` names the list
 * where a page has more than one.
 */
export function Pagination({
  page,
  meta,
  hrefOf,
  label,
}: {
  page: number;
  meta: { totalPages: number; hasNextPage: boolean };
  hrefOf: (page: number) => string;
  label?: string | undefined;
}) {
  if (meta.totalPages <= 1) {
    return null;
  }
  const position = fill(PAGING_COPY.pageOf, { page, pages: meta.totalPages });
  return (
    <nav
      aria-label={label ? `${label}, ${position}` : position}
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className="text-sm text-subtle">{position}</p>
      <div className="flex flex-wrap gap-2">
        {page > 1 ? (
          <Link href={hrefOf(page - 1)} className={QUIET_BUTTON}>
            <ChevronLeft aria-hidden="true" size={16} />
            {PAGING_COPY.previous}
          </Link>
        ) : null}
        {meta.hasNextPage ? (
          <Link href={hrefOf(page + 1)} className={QUIET_BUTTON}>
            {PAGING_COPY.next}
            <ChevronRight aria-hidden="true" size={16} />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
