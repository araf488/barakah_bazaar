import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { StaffMemberView } from '../../../../../components/admin/staff/StaffMemberView';
import { STAFF_ADMIN_ROLES } from '../../../../../lib/admin/roles';
import { requireStaff } from '../../../../../lib/admin/session';
import { getStaffMember } from '../../../../../lib/admin/staff/api';
import { MEMBER_COPY, nameOf } from '../../../../../lib/admin/staff/copy';
import { hasJustMoved, staffMemberPath } from '../../../../../lib/admin/staff/query';

export const dynamic = 'force-dynamic';

/** A malformed id, and no such staff account. */
const NOT_STAFF = new Set([400, 404]);

interface Props {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await getStaffMember((await params).id);
  return result.ok ? { title: nameOf(result.data) } : {};
}

/** One staff member. A customer is the portal's 404 here: they have their own page. */
export default async function AdminStaffMemberPage({ params, searchParams }: Props) {
  const { id } = await params;
  const self = await requireStaff(staffMemberPath(id), STAFF_ADMIN_ROLES);
  const member = await getStaffMember(id);
  if (!member.ok) {
    if (NOT_STAFF.has(member.status)) {
      notFound();
    }
    return (
      <p role="alert" className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-ink">
        {MEMBER_COPY.loadError}
      </p>
    );
  }
  return (
    <StaffMemberView
      member={member.data}
      isSelf={member.data.id === self.id}
      hasJustJoined={hasJustMoved(await searchParams)}
    />
  );
}
