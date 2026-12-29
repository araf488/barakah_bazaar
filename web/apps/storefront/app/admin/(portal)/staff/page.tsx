import type { Metadata } from 'next';

import { StaffView } from '../../../../components/admin/staff/StaffView';
import { STAFF_ADMIN_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';
import { listStaff } from '../../../../lib/admin/staff/api';
import { STAFF_COPY } from '../../../../lib/admin/staff/copy';
import { parseStaffQuery, staffHref } from '../../../../lib/admin/staff/query';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: STAFF_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Everyone who can open this portal, for super admins. */
export default async function AdminStaffPage({ searchParams }: Props) {
  const query = parseStaffQuery(await searchParams);
  const self = await requireStaff(staffHref(query), STAFF_ADMIN_ROLES);
  return <StaffView query={query} result={await listStaff(query)} selfId={self.id} />;
}
