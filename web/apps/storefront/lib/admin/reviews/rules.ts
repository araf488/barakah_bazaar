// Review moderation's shapes, mirrored from the API's ReviewQueryDto, ModerateReviewDto and
// ReviewConstants.

export const REVIEW_STATUSES = ['PENDING', 'PUBLISHED', 'REJECTED'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** The queue's filters: one status, or every review. */
export const REVIEW_FILTERS = [...REVIEW_STATUSES, 'ALL'] as const;
export type ReviewFilter = (typeof REVIEW_FILTERS)[number];

/** What the queue opens on: the reviews nobody has decided yet. */
export const DEFAULT_REVIEW_FILTER: ReviewFilter = 'PENDING';

export const REVIEW_DECISIONS = ['publish', 'reject'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const REVIEWS_PAGE_SIZE = 20;
export const MODERATION_NOTE_MAX_LENGTH = 500;
