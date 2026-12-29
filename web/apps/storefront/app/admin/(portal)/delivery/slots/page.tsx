import type { Metadata } from 'next';

import { SlotsView } from '../../../../../components/admin/delivery/SlotsView';
import { listSlots } from '../../../../../lib/admin/delivery/api';
import { SLOTS_PATH } from '../../../../../lib/admin/delivery/query';
import { SLOTS_COPY } from '../../../../../lib/admin/delivery/slotCopy';
import { DELIVERY_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';
import { listHubs } from '../../../../../lib/admin/stock/api';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: SLOTS_COPY.title };

export default async function AdminSlotsPage() {
  await requireStaff(SLOTS_PATH, DELIVERY_ROLES);
  const [slots, hubs] = await Promise.all([listSlots(), listHubs()]);
  return <SlotsView slots={slots} hubs={hubs} />;
}
