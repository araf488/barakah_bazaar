import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import type { WaitingReviews } from '../../../lib/admin/dashboard/api';
import { REVIEWS_CARD_COPY } from '../../../lib/admin/dashboard/copy';
import { formatAge } from '../../../lib/admin/dashboard/format';
import { countLabel, fill } from '../../../lib/admin/plural';
import { REVIEW_PATHS } from '../../../lib/admin/reviews/query';

/** How many reviews wait for a decision. Every role that sees this card can open the queue. */
export function ReviewsCard({ reviews, now }: { reviews: WaitingReviews; now: Date }) {
  if (reviews.waiting === 0) {
    return <p className="text-sm text-subtle">{REVIEWS_CARD_COPY.empty}</p>;
  }
  return (
    <Link
      href={REVIEW_PATHS.list}
      className="flex min-h-11 items-center gap-3 underline-offset-4 hover:underline"
    >
      <span className="min-w-0 flex-1 text-sm text-ink">
        <span className="block font-semibold">
          {countLabel(REVIEWS_CARD_COPY.waiting, reviews.waiting)}
        </span>
        {reviews.oldestCreatedAt ? (
          <span className="block text-xs text-subtle">
            {fill(REVIEWS_CARD_COPY.oldest, { age: formatAge(reviews.oldestCreatedAt, now) })}
          </span>
        ) : null}
      </span>
      <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-subtle" />
    </Link>
  );
}
