import type { Metadata } from 'next';

import { NewHubView } from '../../../../../../components/admin/stock/HubView';
import { STOCK_ROLES } from '../../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../../lib/admin/session';
import { HUB_COPY } from '../../../../../../lib/admin/stock/hubCopy';
import { NEW_HUB_PATH } from '../../../../../../lib/admin/stock/query';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: HUB_COPY.newTitle };

export default async function AdminNewHubPage() {
  await requireStaff(NEW_HUB_PATH, STOCK_ROLES);
  return <NewHubView />;
}
