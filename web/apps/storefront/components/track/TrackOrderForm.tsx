'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useId, useState } from 'react';

import { type TrackFormState, trackOrderAction } from '../../lib/guest/actions';
import type { FindError } from '../../lib/guest/findOrder';
import { FORM_ERROR_ID_SUFFIX, SubmitButton, TextField } from '../auth/fields';

const IDLE: TrackFormState = { status: 'idle' };

interface TrackOrderFormProps {
  orderNumber: string;
  phone: string;
  /** Why the last look-up showed nothing. */
  initialError: FindError | null;
}

/** An order number and the phone it was placed with: together they show an order without signing in. */
export function TrackOrderForm({ orderNumber, phone, initialError }: TrackOrderFormProps) {
  const t = useTranslations('track');
  const [state, action] = useActionState(trackOrderAction, IDLE);
  const [number, setNumber] = useState(orderNumber);
  const [mobile, setMobile] = useState(phone);
  const errorId = `${useId()}${FORM_ERROR_ID_SUFFIX}`;
  const typed = state.status === 'error' ? state : null;
  const error = typed?.error ?? initialError;

  return (
    <form
      action={action}
      noValidate
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <TextField
        name="orderNumber"
        label={t('number')}
        hint={t('numberHint')}
        value={number}
        onValueChange={setNumber}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={40}
        dir="ltr"
        invalid={error === 'numberInvalid'}
        errorId={errorId}
        required
      />
      <TextField
        name="phone"
        type="tel"
        inputMode="tel"
        label={t('phone')}
        hint={t('phoneHint')}
        value={mobile}
        onValueChange={setMobile}
        autoComplete="tel"
        invalid={error === 'phoneInvalid'}
        errorId={errorId}
        required
      />
      {error ? (
        <p
          key={typed?.at ?? error}
          id={errorId}
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {t(`errors.${error}`)}
        </p>
      ) : null}
      <SubmitButton label={t('submit')} pending={t('submitting')} />
    </form>
  );
}
