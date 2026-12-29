'use client';

import { useActionState } from 'react';

import { saveLifetimesAction } from '../../../lib/admin/settings/actions';
import type { AuthSettings } from '../../../lib/admin/settings/api';
import { LIFETIMES_COPY } from '../../../lib/admin/settings/copy';
import { EMAIL_GRACE_UNITS, LIFETIME_UNITS } from '../../../lib/admin/settings/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { FIELDSET, LEGEND, WIDE } from '../delivery/parts';
import { AdminInput, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';
import { DurationField } from './DurationField';

const MINUTES_PER_HOUR = 60;

function Lifetime({
  heading,
  name,
  idle,
  absolute,
}: {
  heading: string;
  name: 'customer' | 'staff';
  idle: number;
  absolute: number;
}) {
  return (
    <fieldset className={FIELDSET}>
      <legend className={LEGEND}>{heading}</legend>
      <DurationField
        label={LIFETIMES_COPY.idle}
        name={`${name}Idle`}
        minutes={idle}
        units={LIFETIME_UNITS}
      />
      <DurationField
        label={LIFETIMES_COPY.absolute}
        name={`${name}Absolute`}
        minutes={absolute}
        units={LIFETIME_UNITS}
        hint={LIFETIMES_COPY.absoluteHint}
      />
    </fieldset>
  );
}

/** How long customers and staff stay signed in, and the smaller limits around it. */
export function LifetimesForm({
  settings,
  updatedAt,
}: {
  settings: AuthSettings;
  updatedAt: string | null;
}) {
  const [state, action, pending] = useActionState(saveLifetimesAction, IDLE);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      aria-labelledby="lifetimes-heading"
      className="space-y-5"
    >
      <div className="space-y-1">
        <h2 id="lifetimes-heading" className="font-display text-xl font-semibold text-ink">
          {LIFETIMES_COPY.heading}
        </h2>
        <p className="text-sm text-subtle">{LIFETIMES_COPY.intro}</p>
      </div>
      <input type="hidden" name="updatedAt" value={updatedAt ?? ''} />
      <Lifetime
        heading={LIFETIMES_COPY.customers}
        name="customer"
        idle={settings.customerRefreshIdleMinutes}
        absolute={settings.customerRefreshAbsoluteMinutes}
      />
      <Lifetime
        heading={LIFETIMES_COPY.staff}
        name="staff"
        idle={settings.staffRefreshIdleMinutes}
        absolute={settings.staffRefreshAbsoluteMinutes}
      />
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{LIFETIMES_COPY.other}</legend>
        <div className={WIDE}>
          <DurationField
            label={LIFETIMES_COPY.emailGrace}
            name="emailGrace"
            minutes={settings.emailVerificationGraceHours * MINUTES_PER_HOUR}
            units={EMAIL_GRACE_UNITS}
            hint={LIFETIMES_COPY.emailGraceHint}
          />
        </div>
        <AdminInput
          label={LIFETIMES_COPY.renew}
          name="renew"
          defaultValue={String(settings.accessTokenMinutes)}
          inputMode="numeric"
          hint={LIFETIMES_COPY.renewHint}
          required
        />
        <AdminInput
          label={LIFETIMES_COPY.reuse}
          name="reuse"
          defaultValue={String(settings.refreshReuseGraceSeconds)}
          inputMode="numeric"
          hint={LIFETIMES_COPY.reuseHint}
          required
        />
      </fieldset>
      <StaffNotice state={state} done={LIFETIMES_COPY.saved} />
      <AdminSubmit label={LIFETIMES_COPY.save} pending={LIFETIMES_COPY.saving} busy={pending} />
    </form>
  );
}
