import { REVIEW_STATUS_LABELS } from '../../../lib/admin/reviews/copy';
import type { ReviewStatus } from '../../../lib/admin/reviews/rules';

/** Amber waiting for a decision, green published, red rejected. The word carries it. */
const TONE: Readonly<Record<ReviewStatus, string>> = {
  PENDING: 'border-amber-200 bg-amber-50 text-amber-900',
  PUBLISHED: 'border-green-200 bg-green-50 text-green-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-800',
};

export function ReviewStatusPill({ status }: { status: ReviewStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[status]}`}
    >
      {REVIEW_STATUS_LABELS[status]}
    </span>
  );
}
