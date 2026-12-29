'use client';

import { useActionState } from 'react';

import { createCustomerAction } from '../../../lib/admin/customers/actions';
import { LANGUAGE_LABELS, NEW_CUSTOMER_COPY } from '../../../lib/admin/customers/copy';
import { EMAIL_MAX_LENGTH, LANGUAGES } from '../../../lib/admin/customers/rules';
import { IDLE } from '../../../lib/admin/staffCall';
import { FULL_NAME_MAX_LENGTH } from '../../../lib/auth/rules';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { AdminInput, AdminSelect, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';

const LANGUAGE_OPTIONS = LANGUAGES.map((value) => ({ value, label: LANGUAGE_LABELS[value] }));

/** Opens an account on someone's behalf. No password: only the customer ever chooses one. */
export function CustomerForm() {
  const [state, action, pending] = useActionState(createCustomerAction, IDLE);
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-5"
    >
      <div className="grid gap-4 rounded-xl border border-border bg-white p-4 sm:grid-cols-2">
        <AdminInput
          label={NEW_CUSTOMER_COPY.fullName}
          name="fullName"
          maxLength={FULL_NAME_MAX_LENGTH}
          required
          className="sm:col-span-2"
        />
        <AdminInput
          label={NEW_CUSTOMER_COPY.email}
          name="email"
          type="email"
          dir="ltr"
          maxLength={EMAIL_MAX_LENGTH}
          required
        />
        <AdminSelect
          label={NEW_CUSTOMER_COPY.language}
          name="language"
          options={LANGUAGE_OPTIONS}
          defaultValue={LANGUAGES[0]}
        />
      </div>
      <StaffNotice state={state} done="" />
      <AdminSubmit
        label={NEW_CUSTOMER_COPY.submit}
        pending={NEW_CUSTOMER_COPY.submitting}
        busy={pending}
      />
    </form>
  );
}
