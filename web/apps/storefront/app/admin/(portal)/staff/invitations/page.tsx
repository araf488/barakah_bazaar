import type { Metadata } from 'next';

import { InvitationsView } from '../../../../../components/admin/staff/InvitationsView';
import { STAFF_ADMIN_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';
import { listInvitations } from '../../../../../lib/admin/staff/api';
import { INVITATIONS_COPY } from '../../../../../lib/admin/staff/copy';
import { invitationsHref, parseInvitationQuery } from '../../../../../lib/admin/staff/query';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: INVITATIONS_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminInvitationsPage({ searchParams }: Props) {
  const query = parseInvitationQuery(await searchParams);
  await requireStaff(invitationsHref(query), STAFF_ADMIN_ROLES);
  return <InvitationsView query={query} result={await listInvitations(query)} />;
}
