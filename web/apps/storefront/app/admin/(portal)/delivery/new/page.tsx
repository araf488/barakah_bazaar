import type { Metadata } from 'next';

import { LoadError } from '../../../../../components/admin/delivery/parts';
import { NewZoneView } from '../../../../../components/admin/delivery/ZoneView';
import { listZones } from '../../../../../lib/admin/delivery/api';
import { NEW_ZONE_PATH } from '../../../../../lib/admin/delivery/query';
import { ZONE_COPY, ZONES_COPY } from '../../../../../lib/admin/delivery/zoneCopy';
import { DELIVERY_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: ZONE_COPY.newTitle };

/** A blank zone. The other zones are read to say which places are already in one. */
export default async function AdminNewZonePage() {
  await requireStaff(NEW_ZONE_PATH, DELIVERY_ROLES);
  const zones = await listZones();
  return zones.ok ? (
    <NewZoneView others={zones.data} />
  ) : (
    <LoadError message={ZONES_COPY.loadError} />
  );
}
