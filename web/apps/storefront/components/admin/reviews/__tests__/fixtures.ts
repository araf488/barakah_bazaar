import type { AdminReview, ReviewPage } from '../../../../lib/admin/reviews/api';

export const review = (over: Partial<AdminReview> = {}): AdminReview => ({
  id: 'r1',
  productId: 'p1',
  productNameEn: 'Ajwa Dates',
  productSlug: 'ajwa-dates',
  rating: 4,
  title: 'Very sweet',
  body: 'Fresh and soft.',
  createdAt: '2026-12-10T05:30:00.000Z',
  status: 'PENDING',
  userId: 'u1',
  moderatedBy: null,
  moderatedAt: null,
  moderationNote: null,
  ...over,
});

export const reviewPage = (items: AdminReview[] = [review()], over: Partial<ReviewPage> = {}) => ({
  ok: true as const,
  data: { items, total: items.length, page: 1, pageSize: 20, ...over },
});
