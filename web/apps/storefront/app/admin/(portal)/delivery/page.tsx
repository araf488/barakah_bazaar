import type { Metadata } from 'next';

import { ZonesView } from '../../../../components/admin/delivery/ZonesView';
import { listZones } from '../../../../lib/admin/delivery/api';
import { DELIVERY_PATH } from '../../../../lib/admin/delivery/query';
import { ZONES_COPY } from '../../../../lib/admin/delivery/zoneCopy';
import { DELIVERY_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: ZONES_COPY.title };

export default async function AdminZonesPage() {
  await requireStaff(DELIVERY_PATH, DELIVERY_ROLES);
  return <ZonesView result={await listZones()} />;
}
