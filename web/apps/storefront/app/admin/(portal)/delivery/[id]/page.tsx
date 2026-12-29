import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LoadError } from '../../../../../components/admin/delivery/parts';
import { ZoneView } from '../../../../../components/admin/delivery/ZoneView';
import { listZones } from '../../../../../lib/admin/delivery/api';
import { zonePath } from '../../../../../lib/admin/delivery/query';
import { ZONE_COPY } from '../../../../../lib/admin/delivery/zoneCopy';
import { DELIVERY_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const zones = await listZones();
  const zone = zones.ok ? zones.data.find((known) => known.id === id) : undefined;
  return zone ? { title: zone.nameEn } : {};
}

/** One zone. An unknown id is the portal's 404. */
export default async function AdminZonePage({ params }: Props) {
  const { id } = await params;
  await requireStaff(zonePath(id), DELIVERY_ROLES);
  const zones = await listZones();
  if (!zones.ok) {
    return <LoadError message={ZONE_COPY.loadError} />;
  }
  const zone = zones.data.find((known) => known.id === id);
  if (!zone) {
    notFound();
  }
  return <ZoneView zone={zone} others={zones.data.filter((known) => known !== zone)} />;
}
