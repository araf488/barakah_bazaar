import { STAFF_TABS_COPY } from '../../../lib/admin/staff/copy';
import { INVITATIONS_PATH, STAFF_PATH } from '../../../lib/admin/staff/query';
import { SectionTabs } from '../SectionTabs';

/** Who is staff, and who has been asked to be. */
export function StaffTabs({ current }: { current: 'staff' | 'invitations' }) {
  return (
    <SectionTabs
      label={STAFF_TABS_COPY.label}
      tabs={[
        { label: STAFF_TABS_COPY.staff, href: STAFF_PATH, current: current === 'staff' },
        {
          label: STAFF_TABS_COPY.invitations,
          href: INVITATIONS_PATH,
          current: current === 'invitations',
        },
      ]}
    />
  );
}
