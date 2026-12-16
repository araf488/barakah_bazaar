import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import Link from 'next/link';

import { productPath } from '../../../lib/admin/catalog/query';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel } from '../../../lib/admin/plural';
import type { AdminReview, ReviewListQuery, ReviewPage } from '../../../lib/admin/reviews/api';
import {
  MODERATED_NOTICES,
  REVIEW_FILTER_LABELS,
  REVIEW_STATUS_LABELS,
  REVIEWS_COPY,
} from '../../../lib/admin/reviews/copy';
import { reviewsHref } from '../../../lib/admin/reviews/query';
import { REVIEW_FILTERS, type ReviewDecision } from '../../../lib/admin/reviews/rules';
import { shopProductPath } from '../../../lib/admin/routes';
import { formatOrderMoment } from '../../../lib/orders/format';
import { StarRow } from '../../reviews/StarRow';
import { QUIET_BUTTON } from '../fields';
import { ModerateReview } from './ModerateReview';
import { ReviewStatusPill } from './ReviewStatusPill';

const LOCALE = 'en';

const fill = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

const LINK =
  'inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand underline-offset-4 hover:underline';

/** Who decided and what they noted, for a review that is no longer waiting. */
function Decision({ review }: { review: AdminReview }) {
  if (review.status === 'PENDING' || review.moderatedAt === null) {
    return null;
  }
  return (
    <div className="space-y-1 border-t border-border pt-3 text-xs text-subtle">
      <p>
        {fill(REVIEWS_COPY.decidedOn, {
          status: REVIEW_STATUS_LABELS[review.status],
          date: formatOrderMoment(review.moderatedAt, LOCALE),
        })}
      </p>
      {review.moderationNote ? (
        <p className="text-ink">
          <span className="font-semibold">{REVIEWS_COPY.savedNote}: </span>
          {review.moderationNote}
        </p>
      ) : null}
    </div>
  );
}

function ReviewCard({ review, query }: { review: AdminReview; query: ReviewListQuery }) {
  const titleId = `review-${review.id}`;
  return (
    <li>
      <article
        aria-labelledby={titleId}
        className="space-y-3 rounded-2xl border border-border bg-white p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 space-y-1">
            <p id={titleId} className="text-sm font-semibold break-words text-ink">
              {review.productNameEn}
            </p>
            <p className="flex flex-wrap items-center gap-2 text-xs text-subtle">
              <StarRow rating={review.rating} size={14} />
              <span>{fill(REVIEWS_COPY.rating, { rating: review.rating })}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={review.createdAt}>
                {fill(REVIEWS_COPY.writtenOn, {
                  date: formatOrderMoment(review.createdAt, LOCALE),
                })}
              </time>
            </p>
          </div>
          <ReviewStatusPill status={review.status} />
        </div>
        <div className="space-y-1 text-sm text-ink">
          {review.title ? <p className="font-semibold break-words">{review.title}</p> : null}
          {review.body ? (
            <p className="break-words whitespace-pre-line">{review.body}</p>
          ) : (
            <p className="text-subtle italic">{REVIEWS_COPY.noWords}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-x-5">
          <Link href={productPath(review.productId)} className={LINK}>
            {REVIEWS_COPY.openProduct}
          </Link>
          <a
            href={shopProductPath(review.productSlug)}
            target="_blank"
            rel="noopener"
            className={LINK}
          >
            {REVIEWS_COPY.viewInShop}
            <ExternalLink aria-hidden="true" size={14} />
          </a>
        </div>
        {review.status === 'PENDING' ? (
          <ModerateReview reviewId={review.id} filter={query.filter} page={query.page} />
        ) : (
          <Decision review={review} />
        )}
      </article>
    </li>
  );
}

function Filters({ query }: { query: ReviewListQuery }) {
  return (
    <nav aria-label={REVIEWS_COPY.filterLabel}>
      <ul className="flex flex-wrap gap-2">
        {REVIEW_FILTERS.map((filter) => {
          const current = query.filter === filter;
          return (
            <li key={filter}>
              <Link
                href={reviewsHref({ filter, page: 1 })}
                aria-current={current ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${
                  current
                    ? 'border-brand bg-brand text-white'
                    : 'border-border bg-white text-ink hover:border-brand hover:text-brand'
                }`}
              >
                {REVIEW_FILTER_LABELS[filter]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Pagination({ query, page }: { query: ReviewListQuery; page: ReviewPage }) {
  const pages = Math.ceil(page.total / page.pageSize);
  if (pages <= 1) {
    return null;
  }
  const label = fill(REVIEWS_COPY.pageOf, { page: query.page, pages });
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-subtle">{label}</p>
      <div className="flex gap-2">
        {query.page > 1 ? (
          <Link href={reviewsHref({ ...query, page: query.page - 1 })} className={QUIET_BUTTON}>
            <ChevronLeft aria-hidden="true" size={16} />
            {REVIEWS_COPY.previous}
          </Link>
        ) : null}
        {query.page < pages ? (
          <Link href={reviewsHref({ ...query, page: query.page + 1 })} className={QUIET_BUTTON}>
            {REVIEWS_COPY.next}
            <ChevronRight aria-hidden="true" size={16} />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

function Results({ query, result }: { query: ReviewListQuery; result: Loaded<ReviewPage> }) {
  if (!result.ok) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-border bg-white px-6 py-10 text-center text-sm text-ink"
      >
        <p>{REVIEWS_COPY.loadError}</p>
        <Link href={reviewsHref(query)} className={`${QUIET_BUTTON} mt-4`}>
          {REVIEWS_COPY.retry}
        </Link>
      </div>
    );
  }
  if (result.data.items.length === 0) {
    // Deciding the last review on a later page empties it; the first page may still hold more.
    return (
      <div className="rounded-2xl border border-dashed border-border bg-white px-6 py-10 text-center text-sm text-subtle">
        <p>{REVIEWS_COPY.empty[query.filter]}</p>
        {query.page > 1 ? (
          <Link href={reviewsHref({ ...query, page: 1 })} className={`${QUIET_BUTTON} mt-4`}>
            {REVIEWS_COPY.firstPage}
          </Link>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        {result.data.items.map((review) => (
          <ReviewCard key={review.id} review={review} query={query} />
        ))}
      </ul>
      <Pagination query={query} page={result.data} />
    </div>
  );
}

/**
 * The moderation queue: waiting reviews first, each with its product and the two decisions. A
 * decision just made is announced at the top, since the review itself leaves the waiting list.
 */
export function ReviewsView({
  query,
  result,
  moderated,
}: {
  query: ReviewListQuery;
  result: Loaded<ReviewPage>;
  moderated: ReviewDecision | null;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="font-display text-3xl font-semibold text-ink">{REVIEWS_COPY.title}</h1>
        {result.ok ? (
          <p className="text-sm text-subtle">{countLabel(REVIEWS_COPY.count, result.data.total)}</p>
        ) : null}
      </div>
      <Filters query={query} />
      <div role="status">
        {moderated ? (
          <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
            {MODERATED_NOTICES[moderated]}
          </p>
        ) : null}
      </div>
      <Results query={query} result={result} />
    </div>
  );
}
