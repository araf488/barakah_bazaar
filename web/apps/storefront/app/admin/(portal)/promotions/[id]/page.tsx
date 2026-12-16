import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PromotionEditView } from '../../../../../components/admin/promotions/PromotionEditView';
import { getStaffPromotion } from '../../../../../lib/admin/promotions/api';
import { PROMOTION_COPY } from '../../../../../lib/admin/promotions/copy';
import { promotionPath } from '../../../../../lib/admin/promotions/query';
import { CATALOG_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

const STATUS_NOT_FOUND = 404;
const STATUS_BAD_REQUEST = 400;

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await getStaffPromotion((await params).id);
  return result.ok ? { title: result.data.code } : {};
}

/** One promo code to edit. An unknown or malformed id is the portal's 404. */
export default async function AdminPromotionPage({ params }: Props) {
  const { id } = await params;
  await requireStaff(promotionPath(id), CATALOG_ROLES);
  const result = await getStaffPromotion(id);
  if (!result.ok && (result.status === STATUS_NOT_FOUND || result.status === STATUS_BAD_REQUEST)) {
    notFound();
  }
  if (!result.ok) {
    return (
      <p role="alert" className="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-ink">
        {PROMOTION_COPY.loadError}
      </p>
    );
  }
  return <PromotionEditView promotion={result.data} now={new Date()} />;
}
