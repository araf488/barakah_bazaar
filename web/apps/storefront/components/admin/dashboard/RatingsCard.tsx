import { formatRating } from '@barakah/ui';
import Link from 'next/link';

import type { CatalogReport, LowRating } from '../../../lib/admin/dashboard/api';
import { RANGE_COPY, RATINGS_COPY } from '../../../lib/admin/dashboard/copy';
import { countLabel, fill } from '../../../lib/admin/plural';
import { reviewsHref } from '../../../lib/admin/reviews/query';
import { QUIET_BUTTON } from '../fields';
import { DashboardCard } from './DashboardCard';

function LowRatings({ low }: { low: readonly LowRating[] }) {
  if (low.length === 0) {
    return <p className="mt-3 text-sm text-subtle">{RATINGS_COPY.noneLow}</p>;
  }
  return (
    <>
      <h4 className="mt-4 text-sm font-semibold text-ink">{RATINGS_COPY.low}</h4>
      <ul className="divide-y divide-border">
        {low.map(({ reviewId, productName, rating, title }) => (
          <li key={reviewId} className="flex items-start justify-between gap-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block break-words text-ink">{productName}</span>
              {title ? <span className="block break-words text-subtle">{title}</span> : null}
            </span>
            <span className="shrink-0 text-ink tabular-nums">
              {countLabel(RATINGS_COPY.stars, rating)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What buyers thought in the period, the unhappy ones by name of the product. */
export function RatingsCard({ report: { ratings, period } }: { report: CatalogReport }) {
  return (
    <DashboardCard title={RATINGS_COPY.title}>
      {ratings.average === null ? (
        <p className="text-sm text-subtle">
          {fill(RATINGS_COPY.empty, { during: RANGE_COPY[period.range].during })}
        </p>
      ) : (
        <>
          <p className="text-sm text-subtle">
            <span className="font-display text-2xl font-semibold text-ink">
              {formatRating(ratings.average)}
            </span>{' '}
            {RATINGS_COPY.outOf}, {countLabel(RATINGS_COPY.from, ratings.count)}
          </p>
          <LowRatings low={ratings.low} />
          <Link
            href={reviewsHref({ filter: 'PUBLISHED', page: 1 })}
            className={`${QUIET_BUTTON} mt-3`}
          >
            {RATINGS_COPY.view}
          </Link>
        </>
      )}
    </DashboardCard>
  );
}
