import { cache } from 'react';

import { type CallerContext, callApi, callApiExplained } from '../../auth/api';
import type { Loaded } from '../orders/api';
import { staffCaller } from '../session';
import {
  type ReviewDecision,
  type ReviewFilter,
  REVIEWS_PAGE_SIZE,
  type ReviewStatus,
} from './rules';

// The staff review routes (src/modules/review/review.controller.ts, AdminReviewController).

export interface AdminReview {
  id: string;
  productId: string;
  productNameEn: string;
  productSlug: string;
  rating: number;
  title: string | null;
  body: string | null;
  createdAt: string;
  status: ReviewStatus;
  userId: string;
  moderatedBy: string | null;
  moderatedAt: string | null;
  moderationNote: string | null;
}

export interface ReviewPage {
  items: AdminReview[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ReviewListQuery {
  filter: ReviewFilter;
  page: number;
}

const REVIEWS = '/admin/reviews';
const unsigned = { ok: false, status: 401 } as const;

export const listStaffReviews = cache(
  async (filter: ReviewFilter, page: number): Promise<Loaded<ReviewPage>> => {
    const caller = await staffCaller();
    if (!caller) {
      return unsigned;
    }
    const params = new URLSearchParams({ page: String(page), pageSize: String(REVIEWS_PAGE_SIZE) });
    if (filter !== 'ALL') {
      params.set('status', filter);
    }
    return callApi<ReviewPage>('GET', `${REVIEWS}?${params}`, caller);
  },
);

export const staffReviewApi = {
  moderate: (caller: CallerContext, id: string, decision: ReviewDecision, note: string | null) =>
    callApiExplained<{ id: string }>(
      'POST',
      `${REVIEWS}/${encodeURIComponent(id)}/${decision}`,
      caller,
      note ? { note } : {},
    ),
};
