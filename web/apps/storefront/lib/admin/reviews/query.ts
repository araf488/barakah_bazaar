import type { ReviewListQuery } from './api';
import {
  DEFAULT_REVIEW_FILTER,
  REVIEW_DECISIONS,
  REVIEW_FILTERS,
  type ReviewDecision,
  type ReviewFilter,
} from './rules';

export const REVIEW_PATHS = { list: '/admin/reviews' } as const;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

/** A filter from text; anything unknown is the waiting queue. */
export const asFilter = (value: string): ReviewFilter =>
  REVIEW_FILTERS.includes(value as ReviewFilter) ? (value as ReviewFilter) : DEFAULT_REVIEW_FILTER;

/** A page number from text; anything unreadable is the first page. */
export const parseReviewPage = (value: string): number => {
  const page = Number.parseInt(value, 10);
  return Number.isInteger(page) && page > 1 ? page : 1;
};

/** The queue's filter and page from its address; anything unreadable is the pending first page. */
export const parseReviewQuery = (params: Params | undefined): ReviewListQuery => ({
  filter: asFilter(first(params?.status)),
  page: parseReviewPage(first(params?.page)),
});

/** The decision just made, carried back to the queue so it can say what happened. */
export const parseModerated = (params: Params | undefined): ReviewDecision | null => {
  const value = first(params?.moderated) as ReviewDecision;
  return REVIEW_DECISIONS.includes(value) ? value : null;
};

export const reviewsHref = (
  query: ReviewListQuery,
  moderated?: ReviewDecision | undefined,
): string => {
  const params = new URLSearchParams();
  if (query.filter !== DEFAULT_REVIEW_FILTER) {
    params.set('status', query.filter);
  }
  if (query.page > 1) {
    params.set('page', String(query.page));
  }
  if (moderated) {
    params.set('moderated', moderated);
  }
  const text = params.toString();
  return text ? `${REVIEW_PATHS.list}?${text}` : REVIEW_PATHS.list;
};
