import type { Metadata } from 'next';

import { PromotionsView } from '../../../../components/admin/promotions/PromotionsView';
import { listStaffPromotions } from '../../../../lib/admin/promotions/api';
import { PROMOTIONS_COPY } from '../../../../lib/admin/promotions/copy';
import { parsePromotionPage, promotionsHref } from '../../../../lib/admin/promotions/query';
import { CATALOG_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: PROMOTIONS_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Every promo code, for the roles that run campaigns. */
export default async function AdminPromotionsPage({ searchParams }: Props) {
  const page = parsePromotionPage(await searchParams);
  await requireStaff(promotionsHref(page), CATALOG_ROLES);
  const result = await listStaffPromotions(page);
  return <PromotionsView page={page} result={result} now={new Date()} />;
}
