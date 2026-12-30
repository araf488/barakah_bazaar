import Link from 'next/link';

import { setAccountEnabledAction } from '../../../lib/admin/customers/actions';
import { CUSTOMER_COPY, ENABLE_COPY } from '../../../lib/admin/customers/copy';
import { fill } from '../../../lib/admin/plural';
import { ROLE_LABELS } from '../../../lib/admin/roles';
import { ADMIN_ROUTES } from '../../../lib/admin/routes';
import { resetTwoStepAction, signOutStaffAction } from '../../../lib/admin/staff/actions';
import type { StaffMemberDetail } from '../../../lib/admin/staff/api';
import {
  DISABLE_STAFF_COPY,
  MEMBER_COPY,
  nameOf,
  SIGN_OUT_COPY,
  TWO_STEP_COPY,
} from '../../../lib/admin/staff/copy';
import { STAFF_PATH } from '../../../lib/admin/staff/query';
import { formatOrderDate } from '../../../lib/orders/format';
import {
  AccountHeading,
  ArrivalNotice,
  BackLink,
  EmailFact,
  Fact,
  Facts,
  PhoneFact,
} from '../AccountParts';
import { ConfirmAction } from '../ConfirmAction';
import { named } from '../confirmCopy';
import { NoticeArea } from '../stock/NoticeArea';
import { RoleForm } from './RoleForm';

const LOCALE = 'en';

function Details({ member }: { member: StaffMemberDetail }) {
  const { email, emailVerified, phone, createdAt, lastSeenAt } = member;
  return (
    <Facts id="staff-details" heading={CUSTOMER_COPY.detailsHeading}>
      <Fact label={MEMBER_COPY.role}>{ROLE_LABELS[member.role]}</Fact>
      <Fact label={MEMBER_COPY.twoStep}>
        {member.twoStepOn ? MEMBER_COPY.twoStepOn : MEMBER_COPY.twoStepOff}
      </Fact>
      <Fact label={CUSTOMER_COPY.email}>
        <EmailFact email={email} isVerified={emailVerified} hint={MEMBER_COPY.emailHint} />
      </Fact>
      <Fact label={CUSTOMER_COPY.phone}>
        <PhoneFact phone={phone} none={MEMBER_COPY.noPhone} />
      </Fact>
      <Fact label={MEMBER_COPY.joined}>{formatOrderDate(createdAt, LOCALE)}</Fact>
      <Fact label={CUSTOMER_COPY.lastSeen}>
        {lastSeenAt ? formatOrderDate(lastSeenAt, LOCALE) : CUSTOMER_COPY.notSeen}
      </Fact>
    </Facts>
  );
}

/** What only makes sense while the account can be signed in to, ending with switching it off. */
function WhileEnabled({ member }: { member: StaffMemberDetail }) {
  const { id } = member;
  const name = nameOf(member);
  return (
    <>
      <ConfirmAction {...named(SIGN_OUT_COPY, name)} action={signOutStaffAction} fields={{ id }} />
      {member.twoStepOn ? (
        <ConfirmAction
          {...named(TWO_STEP_COPY, name)}
          action={resetTwoStepAction}
          fields={{ id }}
        />
      ) : null}
      <ConfirmAction
        {...named(DISABLE_STAFF_COPY, name)}
        action={setAccountEnabledAction}
        fields={{ id, enabled: 'false' }}
      />
    </>
  );
}

function Changes({ member }: { member: StaffMemberDetail }) {
  const { id, role, isActive } = member;
  return (
    <div className="space-y-4">
      <NoticeArea>
        {/* Keyed: the choice starts again once the role it named is the role they have. */}
        <RoleForm key={role} account={member} />
        {isActive ? (
          <WhileEnabled member={member} />
        ) : (
          <ConfirmAction
            {...ENABLE_COPY}
            done={fill(ENABLE_COPY.done, { name: nameOf(member) })}
            action={setAccountEnabledAction}
            fields={{ id, enabled: 'true' }}
          />
        )}
      </NoticeArea>
    </div>
  );
}

/** One staff member: their role, how they sign in, and what a super admin can do about either. */
export function StaffMemberView({
  member,
  isSelf,
  hasJustJoined,
}: {
  member: StaffMemberDetail;
  isSelf: boolean;
  /** Set on the page of a customer who was just made staff. */
  hasJustJoined: boolean;
}) {
  const name = nameOf(member);
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <BackLink href={STAFF_PATH} label={MEMBER_COPY.back} />
        <AccountHeading name={name} isActive={member.isActive} />
      </div>
      {hasJustJoined ? (
        <ArrivalNotice tone="good">
          {fill(MEMBER_COPY.madeStaff, { name, role: ROLE_LABELS[member.role] })}
        </ArrivalNotice>
      ) : null}
      <Details member={member} />
      {isSelf ? (
        <div className="rounded-xl border border-border bg-warm px-4 py-3 text-sm text-ink">
          <p>{MEMBER_COPY.self}</p>
          <Link
            href={ADMIN_ROUTES.account}
            className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
          >
            {MEMBER_COPY.selfLink}
          </Link>
        </div>
      ) : (
        <Changes member={member} />
      )}
    </div>
  );
}
