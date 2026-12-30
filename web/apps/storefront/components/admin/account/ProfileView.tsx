import { PROFILE_COPY } from '../../../lib/admin/account/copy';
import { typedPhone } from '../../../lib/admin/account/forms';
import { ROLE_LABELS } from '../../../lib/admin/roles';
import type { StaffUser } from '../../../lib/admin/session';
import { formatOrderDate } from '../../../lib/orders/format';
import { Fact, Facts } from '../AccountParts';
import { AccountPage } from './AccountPage';
import { ProfileForm } from './ProfileForm';

const LOCALE = 'en';

/** What a staff member may change about themselves, then what only somebody else can. */
export function ProfileView({ user }: { user: StaffUser }) {
  return (
    <AccountPage current="profile">
      <ProfileForm fullName={user.fullName ?? ''} phone={typedPhone(user.phone)} />
      <Facts id="account-fixed" heading={PROFILE_COPY.fixedHeading}>
        <Fact label={PROFILE_COPY.email}>
          <span dir="ltr" className="break-all">
            {user.email}
          </span>
          <span className="mt-1 block text-xs text-subtle">{PROFILE_COPY.emailHint}</span>
        </Fact>
        <Fact label={PROFILE_COPY.role}>
          {ROLE_LABELS[user.role]}
          {user.role === 'SUPER_ADMIN' ? null : (
            <span className="mt-1 block text-xs text-subtle">{PROFILE_COPY.roleHint}</span>
          )}
        </Fact>
        <Fact label={PROFILE_COPY.joined}>{formatOrderDate(user.createdAt, LOCALE)}</Fact>
      </Facts>
    </AccountPage>
  );
}
