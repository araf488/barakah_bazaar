import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LoadError } from '../../../../../../components/admin/delivery/parts';
import { SlotView } from '../../../../../../components/admin/delivery/SlotView';
import { listSlots } from '../../../../../../lib/admin/delivery/api';
import { slotPath } from '../../../../../../lib/admin/delivery/query';
import { SLOT_COPY } from '../../../../../../lib/admin/delivery/slotCopy';
import { DELIVERY_ROLES } from '../../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../../lib/admin/session';
import { listHubs } from '../../../../../../lib/admin/stock/api';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const slots = await listSlots();
  const slot = slots.ok ? slots.data.find((known) => known.id === id) : undefined;
  return slot ? { title: slot.labelEn } : {};
}

/** One slot. An unknown id is the portal's 404. */
export default async function AdminSlotPage({ params }: Props) {
  const { id } = await params;
  await requireStaff(slotPath(id), DELIVERY_ROLES);
  const [slots, hubs] = await Promise.all([listSlots(), listHubs()]);
  if (!slots.ok || !hubs.ok) {
    return <LoadError message={SLOT_COPY.loadError} />;
  }
  const slot = slots.data.find((known) => known.id === id);
  if (!slot) {
    notFound();
  }
  return <SlotView slot={slot} hubs={hubs.data} />;
}
