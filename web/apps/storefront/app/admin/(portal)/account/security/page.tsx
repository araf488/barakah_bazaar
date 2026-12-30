import type { Metadata } from 'next';

import { SecurityView } from '../../../../../components/admin/account/SecurityView';
import { getStaffDevices } from '../../../../../lib/admin/account/api';
import { ACCOUNT_COPY } from '../../../../../lib/admin/account/copy';
import { ADMIN_ROUTES } from '../../../../../lib/admin/routes';
import { requireStaff } from '../../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: ACCOUNT_COPY.security };

/** The signed-in staff member's own password and devices. For every staff role. */
export default async function AdminAccountSecurityPage() {
  await requireStaff(ADMIN_ROUTES.accountSecurity);
  return <SecurityView devices={await getStaffDevices()} />;
}
