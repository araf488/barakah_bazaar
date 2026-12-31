'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useId, useState } from 'react';

import { type GuestDetailsState, saveGuestDetailsAction } from '../../../lib/guest/actions';
import type { GuestDetails } from '../../../lib/guest/details';
import { MAX_GUEST_EMAIL_LENGTH } from '../../../lib/guest/email';
import { AddressFields } from '../../account/AddressFields';
import { FORM_ERROR_ID_SUFFIX, SubmitButton, TextField } from '../../auth/fields';
import { submitKeepingChoices } from '../submitKeepingChoices';

const IDLE: GuestDetailsState = { status: 'idle' };

/**
 * Name, mobile and address of somebody without an account, and an email address if they want news
 * of the order there. Checked here first and again by the API, which also knows the places.
 */
export function GuestDetailsForm({ details }: { details: GuestDetails | null }) {
  const t = useTranslations();
  const [state, action, saving] = useActionState(saveGuestDetailsAction, IDLE);
  const [email, setEmail] = useState(details?.email ?? '');
  const errorId = `${useId()}${FORM_ERROR_ID_SUFFIX}`;
  const error = state.status === 'error' ? state.error : undefined;

  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <p className="text-sm text-subtle">{t('checkout.guest.intro')}</p>
      <AddressFields initial={details ?? undefined} error={error} errorId={errorId}>
        <TextField
          name="email"
          type="email"
          inputMode="email"
          label={t('checkout.guest.email')}
          value={email}
          onValueChange={setEmail}
          autoComplete="email"
          maxLength={MAX_GUEST_EMAIL_LENGTH}
          hint={t('checkout.guest.emailHint')}
          invalid={error === 'emailInvalid'}
          errorId={errorId}
        />
      </AddressFields>
      {state.status === 'error' ? (
        <p
          key={state.at}
          id={errorId}
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {state.error === 'emailInvalid'
            ? t('checkout.guest.emailInvalid')
            : t(`address.errors.${state.error}`)}
        </p>
      ) : null}
      <SubmitButton
        label={t('checkout.guest.save')}
        pending={t('checkout.guest.saving')}
        busy={saving}
      />
    </form>
  );
}
