import type { Metadata } from 'next';

import { LoadError } from '../../../../../../components/admin/delivery/parts';
import { NewSlotView } from '../../../../../../components/admin/delivery/SlotView';
import { newSlotHref, parseSlotHub } from '../../../../../../lib/admin/delivery/query';
import { SLOT_COPY, SLOTS_COPY } from '../../../../../../lib/admin/delivery/slotCopy';
import { DELIVERY_ROLES } from '../../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../../lib/admin/session';
import { listHubs } from '../../../../../../lib/admin/stock/api';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: SLOT_COPY.newTitle };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** A blank slot, for the hub in the address when there is one. */
export default async function AdminNewSlotPage({ searchParams }: Props) {
  const hubId = parseSlotHub(await searchParams);
  await requireStaff(newSlotHref(hubId), DELIVERY_ROLES);
  const hubs = await listHubs();
  return hubs.ok ? (
    <NewSlotView hubs={hubs.data} hubId={hubId} />
  ) : (
    <LoadError message={SLOTS_COPY.loadError} />
  );
}
