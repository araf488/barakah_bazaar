import type { DeviceSessions } from '../../../lib/account/security';
import { changeStaffPasswordAction } from '../../../lib/admin/account/actions';
import { PASSWORD_COPY } from '../../../lib/admin/account/copy';
import { ChangePasswordForm } from '../../account/ChangePasswordForm';
import { AccountPage } from './AccountPage';
import { StaffDevices } from './StaffDevices';

/** A staff member's password, and the devices it has signed in. */
export function SecurityView({ devices }: { devices: DeviceSessions }) {
  return (
    <AccountPage current="security">
      <section
        aria-labelledby="password-heading"
        className="space-y-5 rounded-2xl border border-border bg-white p-5"
      >
        <div className="space-y-1">
          <h2 id="password-heading" className="font-display text-xl font-semibold text-ink">
            {PASSWORD_COPY.heading}
          </h2>
          <p className="text-sm text-subtle">{PASSWORD_COPY.intro}</p>
        </div>
        <ChangePasswordForm change={changeStaffPasswordAction} />
      </section>
      <StaffDevices devices={devices} />
    </AccountPage>
  );
}
