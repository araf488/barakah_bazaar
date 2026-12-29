import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HubView } from '../../../../../../components/admin/stock/HubView';
import { STOCK_ROLES } from '../../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../../lib/admin/session';
import { type Hub, listHubs } from '../../../../../../lib/admin/stock/api';
import { HUB_COPY } from '../../../../../../lib/admin/stock/hubCopy';
import { hubPath } from '../../../../../../lib/admin/stock/query';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ hubId: string }>;
}

/** The API has no route for one hub, and there are only ever a few. */
const findHub = (hubs: Hub[], hubId: string): Hub | undefined =>
  hubs.find((hub) => hub.id === hubId);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { hubId } = await params;
  const hubs = await listHubs();
  const hub = hubs.ok ? findHub(hubs.data, hubId) : undefined;
  return hub ? { title: hub.nameEn } : {};
}

/** One hub. An unknown id is the portal's 404. */
export default async function AdminHubPage({ params }: Props) {
  const { hubId } = await params;
  await requireStaff(hubPath(hubId), STOCK_ROLES);
  const hubs = await listHubs();
  if (!hubs.ok) {
    return (
      <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
        {HUB_COPY.loadError}
      </p>
    );
  }
  const hub = findHub(hubs.data, hubId);
  if (!hub) {
    notFound();
  }
  return <HubView hub={hub} />;
}
