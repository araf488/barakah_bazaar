import type { Metadata } from 'next';

import { AuditView } from '../../../../components/admin/audit/AuditView';
import { getAuditNames, listAudit } from '../../../../lib/admin/audit/api';
import { AUDIT_COPY } from '../../../../lib/admin/audit/copy';
import { auditHref, parseAuditQuery } from '../../../../lib/admin/audit/query';
import { STAFF_ADMIN_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: AUDIT_COPY.title };

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** Who changed what, and what it was before. For super admins. */
export default async function AdminAuditLogPage({ searchParams }: Props) {
  const query = parseAuditQuery(await searchParams);
  await requireStaff(auditHref(query), STAFF_ADMIN_ROLES);
  const [result, names] = await Promise.all([listAudit(query), getAuditNames()]);
  return <AuditView query={query} result={result} names={names} />;
}
