'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import { CUSTOMERS_PATH } from '../../../lib/admin/customers/query';
import { EMAIL_MAX_LENGTH } from '../../../lib/admin/customers/rules';
import { ROLE_LABELS, STAFF_ROLES, type StaffRole } from '../../../lib/admin/roles';
import { inviteStaffAction } from '../../../lib/admin/staff/actions';
import { INVITE_COPY, ROLE_COPY } from '../../../lib/admin/staff/copy';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSelect, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';
import { opensText } from './RoleForm';
import { useDelivery } from './useDelivery';

const ROLE_OPTIONS = STAFF_ROLES.map((value) => ({ value, label: ROLE_LABELS[value] }));

function Fields() {
  const [role, setRole] = useState<StaffRole>();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <AdminInput
        label={INVITE_COPY.email}
        name="email"
        type="email"
        dir="ltr"
        maxLength={EMAIL_MAX_LENGTH}
        required
      />
      <AdminSelect
        label={INVITE_COPY.role}
        name="role"
        options={ROLE_OPTIONS}
        placeholder={ROLE_COPY.placeholder}
        hint={role ? opensText(role) : undefined}
        onChange={(value) => setRole(STAFF_ROLES.find((known) => known === value))}
        required
      />
    </div>
  );
}

const typedEmail = (form: FormData): string => String(form.get('email') ?? '').trim();

/** Offers a staff role to someone with no account. Cleared once it is sent. */
export function InviteForm() {
  const headingId = useId();
  const [state, action, pending] = useDelivery(inviteStaffAction, INVITE_COPY.emailed, typedEmail);
  const isSent = state.status === 'done' || state.status === 'link';
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <div className="space-y-1">
        <h2 id={headingId} className="font-display text-xl font-semibold text-ink">
          {INVITE_COPY.heading}
        </h2>
        <p className="text-sm text-subtle">{INVITE_COPY.intro}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-subtle">
          {INVITE_COPY.existing}
          <Link
            href={CUSTOMERS_PATH}
            className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
          >
            {INVITE_COPY.existingLink}
          </Link>
        </p>
      </div>
      <form
        action={action}
        onSubmit={(event) => submitKeepingChoices(event, action)}
        noValidate
        className="space-y-4"
      >
        <Fields key={isSent ? state.at : 'typing'} />
        {state.status === 'error' ? <StaffNotice state={state} done="" /> : null}
        <AdminSubmit label={INVITE_COPY.submit} pending={INVITE_COPY.submitting} busy={pending} />
      </form>
    </section>
  );
}
