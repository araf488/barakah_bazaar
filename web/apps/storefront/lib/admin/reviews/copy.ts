import type { ReviewDecision, ReviewFilter, ReviewStatus } from './rules';

// The words of the review moderation screen. English only, like the rest of the portal.

export const REVIEW_STATUS_LABELS: Readonly<Record<ReviewStatus, string>> = {
  PENDING: 'Waiting',
  PUBLISHED: 'Published',
  REJECTED: 'Rejected',
};

export const REVIEW_FILTER_LABELS: Readonly<Record<ReviewFilter, string>> = {
  PENDING: 'Waiting',
  PUBLISHED: 'Published',
  REJECTED: 'Rejected',
  ALL: 'All',
};

export const REVIEW_FORM_ERRORS = {
  invalid: 'Something in the form is not right. Reload the page and try again.',
  noteTooLong: 'The note is too long: keep it to {max} characters.',
} as const;

export const MODERATED_NOTICES: Readonly<Record<ReviewDecision, string>> = {
  publish: 'Review published. It now shows on the product page and counts in its rating.',
  reject: 'Review rejected. The customer’s words stay hidden from the shop.',
};

export const REVIEWS_COPY = {
  title: 'Reviews',
  count: { one: '{count} review', other: '{count} reviews' },
  filterLabel: 'Show reviews',
  loadError: 'The reviews could not be loaded. Try again in a moment.',
  retry: 'Try again',
  empty: {
    PENDING: 'Nothing waiting. Every review has been decided.',
    PUBLISHED: 'No published reviews yet.',
    REJECTED: 'No rejected reviews.',
    ALL: 'No reviews yet.',
  } satisfies Record<ReviewFilter, string>,
  pageOf: 'Page {page} of {pages}',
  previous: 'Previous',
  firstPage: 'Go to the first page',
  next: 'Next',
  rating: '{rating} out of 5',
  noWords: 'Stars only, no written review.',
  openProduct: 'Open in catalog',
  viewInShop: 'View in shop',
  writtenOn: 'Written {date}',
  decidedOn: '{status} {date}',
  noteLabel: 'Internal note (optional)',
  noteHint: 'Only staff see this. Say why, if it helps the next person.',
  savedNote: 'Note',
  publish: 'Publish',
  reject: 'Reject',
} as const;
