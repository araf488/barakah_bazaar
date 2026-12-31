'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useId, useState } from 'react';

import type { Address } from '../../lib/account/api';
import { type AddressFormState, saveAddressAction } from '../../lib/account/actions';
import { FORM_ERROR_ID_SUFFIX, SubmitButton } from '../auth/fields';
import { submitKeepingChoices } from '../checkout/submitKeepingChoices';
import { AddressFields } from './AddressFields';

const IDLE: AddressFormState = { status: 'idle' };

/** The label chips, stored as these English words and shown in the reader's language. */
export const ADDRESS_LABELS = ['Home', 'Office', 'Other'] as const;

interface AddressFormProps {
  /** Present when editing; absent for a new address. */
  address?: Address;
  onDone: () => void;
}

/**
 * New or edited address: a label chip, recipient and mobile, the place chain, the house and
 * road, and an optional post code (filled in from the chosen area when it has one). Validated
 * here first and again by the API, which also checks the place chain.
 */
export function AddressForm({ address, onDone }: AddressFormProps) {
  const t = useTranslations('address');
  const [state, action, saving] = useActionState(saveAddressAction, IDLE);
  const [label, setLabel] = useState(address?.label ?? 'Home');
  const errorId = `${useId()}${FORM_ERROR_ID_SUFFIX}`;

  useEffect(() => {
    if (state.status === 'saved') {
      onDone();
    }
  }, [state, onDone]);

  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-4 rounded-2xl border border-border bg-white p-5"
    >
      <h3 className="font-display text-lg font-semibold text-ink">
        {address ? t('editTitle') : t('newTitle')}
      </h3>
      {address ? <input type="hidden" name="id" value={address.id} /> : null}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink">{t('labelField')}</legend>
        <div className="flex flex-wrap gap-2">
          {ADDRESS_LABELS.map((option) => (
            <label
              key={option}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-white px-4 text-sm font-medium text-ink transition has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
            >
              <input
                type="radio"
                name="label"
                value={option}
                checked={label === option}
                onChange={() => setLabel(option)}
                className="sr-only"
              />
              {t(`labels.${option}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <AddressFields
        initial={address}
        error={state.status === 'error' ? state.error : undefined}
        errorId={errorId}
      />
      {state.status === 'error' ? (
        <p
          id={errorId}
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {t(`errors.${state.error}`)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-48 flex-1">
          <SubmitButton label={t('save')} pending={t('saving')} busy={saving} />
        </div>
        <button
          type="button"
          onClick={onDone}
          className="inline-flex min-h-12 items-center rounded-2xl px-5 font-semibold text-subtle transition hover:bg-warm hover:text-ink"
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
