import type { Metadata } from 'next';

import { NewPromotionView } from '../../../../../components/admin/promotions/PromotionEditView';
import { PROMOTION_COPY } from '../../../../../lib/admin/promotions/copy';
import { PROMOTION_PATHS } from '../../../../../lib/admin/promotions/query';
import { CATALOG_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: PROMOTION_COPY.newTitle };

export default async function AdminNewPromotionPage() {
  await requireStaff(PROMOTION_PATHS.create, CATALOG_ROLES);
  return <NewPromotionView />;
}
