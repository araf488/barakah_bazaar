import type { Metadata } from 'next';

import { HubsView } from '../../../../../components/admin/stock/HubsView';
import { STOCK_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';
import { listHubs } from '../../../../../lib/admin/stock/api';
import { HUBS_COPY } from '../../../../../lib/admin/stock/hubCopy';
import { HUBS_PATH } from '../../../../../lib/admin/stock/query';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: HUBS_COPY.title };

export default async function AdminHubsPage() {
  await requireStaff(HUBS_PATH, STOCK_ROLES);
  return <HubsView result={await listHubs()} />;
}
