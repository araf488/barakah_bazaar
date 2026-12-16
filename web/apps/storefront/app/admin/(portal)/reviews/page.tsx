import type { Metadata } from 'next';

import { ReviewsView } from '../../../../components/admin/reviews/ReviewsView';
import { listStaffReviews } from '../../../../lib/admin/reviews/api';
import { REVIEWS_COPY } from '../../../../lib/admin/reviews/copy';
import { parseModerated, parseReviewQuery, reviewsHref } from '../../../../lib/admin/reviews/query';
import { CATALOG_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: REVIEWS_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Customer reviews to publish or reject, for the roles that run storefront content. */
export default async function AdminReviewsPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = parseReviewQuery(params);
  await requireStaff(reviewsHref(query), CATALOG_ROLES);
  const result = await listStaffReviews(query.filter, query.page);
  return <ReviewsView query={query} result={result} moderated={parseModerated(params)} />;
}
