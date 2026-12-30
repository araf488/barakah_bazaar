'use client';

import { useActionState } from 'react';

import { saveProfileAction } from '../../../lib/admin/account/actions';
import { PROFILE_COPY } from '../../../lib/admin/account/copy';
import { IDLE } from '../../../lib/admin/staffCall';
import { FULL_NAME_MAX_LENGTH } from '../../../lib/auth/rules';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

/** The name and phone a staff member keeps up to date themselves. */
export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, action, pending] = useActionState(saveProfileAction, IDLE);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      aria-labelledby="profile-heading"
      className="space-y-5 rounded-2xl border border-border bg-white p-5"
    >
      <div className="space-y-1">
        <h2 id="profile-heading" className="font-display text-xl font-semibold text-ink">
          {PROFILE_COPY.heading}
        </h2>
        <p className="text-sm text-subtle">{PROFILE_COPY.intro}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminInput
          label={PROFILE_COPY.fullName}
          name="fullName"
          defaultValue={fullName}
          maxLength={FULL_NAME_MAX_LENGTH}
          autoComplete="name"
          required
        />
        <AdminInput
          label={PROFILE_COPY.phone}
          name="phone"
          type="tel"
          dir="ltr"
          defaultValue={phone}
          autoComplete="tel"
          hint={PROFILE_COPY.phoneHint}
        />
      </div>
      <StaffNotice state={state} done={PROFILE_COPY.saved} />
      <AdminSubmit label={PROFILE_COPY.save} pending={PROFILE_COPY.saving} busy={pending} />
    </form>
  );
}
