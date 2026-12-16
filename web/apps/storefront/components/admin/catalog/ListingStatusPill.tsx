import { LISTING_STATUS_LABELS } from '../../../lib/admin/catalog/copy';
import type { ListingStatus } from '../../../lib/admin/catalog/rules';

/** Green on sale, blue waiting for its time, grey a draft, red switched off. The word carries it. */
const TONE: Readonly<Record<ListingStatus, string>> = {
  PUBLISHED: 'border-green-200 bg-green-50 text-green-800',
  SCHEDULED: 'border-blue-200 bg-blue-50 text-blue-800',
  DRAFT: 'border-border bg-warm text-ink',
  INACTIVE: 'border-red-200 bg-red-50 text-red-800',
};

export function ListingStatusPill({ status }: { status: ListingStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[status]}`}
    >
      {LISTING_STATUS_LABELS[status]}
    </span>
  );
}
