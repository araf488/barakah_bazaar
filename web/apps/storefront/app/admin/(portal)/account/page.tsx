import type { Metadata } from 'next';

import { ProfileView } from '../../../../components/admin/account/ProfileView';
import { ACCOUNT_COPY } from '../../../../lib/admin/account/copy';
import { ADMIN_ROUTES } from '../../../../lib/admin/routes';
import { requireStaff } from '../../../../lib/admin/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: ACCOUNT_COPY.title };

/** The signed-in staff member's own name and phone. For every staff role. */
export default async function AdminAccountPage() {
  return <ProfileView user={await requireStaff(ADMIN_ROUTES.account)} />;
}
