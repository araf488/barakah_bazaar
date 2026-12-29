import type { Metadata } from 'next';

import { SettingsView } from '../../../../components/admin/settings/SettingsView';
import { STAFF_ADMIN_ROLES } from '../../../../lib/admin/roles';
import { requireStaff } from '../../../../lib/admin/session';
import { getAuthSettings } from '../../../../lib/admin/settings/api';
import { SETTINGS_COPY } from '../../../../lib/admin/settings/copy';
import { SETTINGS_PATH } from '../../../../lib/admin/settings/query';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: SETTINGS_COPY.title };

/** How long people stay signed in, and whether staff need a second step. For super admins. */
export default async function AdminSignInSettingsPage() {
  await requireStaff(SETTINGS_PATH, STAFF_ADMIN_ROLES);
  return <SettingsView result={await getAuthSettings()} />;
}
