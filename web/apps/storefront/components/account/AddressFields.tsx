'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

import type { AddressInput } from '../../lib/account/api';
import {
  type AddressFieldError,
  MAX_ADDRESS_LINE_LENGTH,
  MAX_RECIPIENT_LENGTH,
} from '../../lib/account/rules';
import { TextField } from '../auth/fields';
import { PlacePicker } from './PlacePicker';

type FieldName = 'recipientName' | 'phone' | 'addressLine' | 'postCode';

const FIELD_FOR_ERROR: Partial<Record<string, FieldName>> = {
  nameMissing: 'recipientName',
  phoneInvalid: 'phone',
  lineMissing: 'addressLine',
  postCodeInvalid: 'postCode',
} satisfies Partial<Record<AddressFieldError, FieldName>>;

type Nullable<T> = { [K in keyof T]?: T[K] | null };

interface AddressFieldsProps {
  /** What is known already. */
  initial?: Nullable<Omit<AddressInput, 'label'>> | undefined;
  /** The form's error, when it has one, to mark the field it is about. */
  error?: string | undefined;
  errorId: string;
  /** More about the person, between their phone and the place. */
  children?: ReactNode;
}

/**
 * Who takes a delivery and where: name, mobile, the place chain, house and road, and an optional
 * post code (filled in from the chosen area when it has one). `addressFieldsOf` reads them back.
 */
export function AddressFields({ initial, error, errorId, children }: AddressFieldsProps) {
  const t = useTranslations('address');
  const [recipientName, setRecipientName] = useState(initial?.recipientName ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [addressLine, setAddressLine] = useState(initial?.addressLine ?? '');
  const [postCode, setPostCode] = useState(initial?.postCode ?? '');
  const invalidField = error ? FIELD_FOR_ERROR[error] : undefined;

  return (
    <>
      <TextField
        name="recipientName"
        label={t('fields.recipientName')}
        value={recipientName}
        onValueChange={setRecipientName}
        autoComplete="name"
        maxLength={MAX_RECIPIENT_LENGTH}
        invalid={invalidField === 'recipientName'}
        errorId={errorId}
        required
      />
      <TextField
        name="phone"
        type="tel"
        inputMode="tel"
        label={t('fields.phone')}
        value={phone}
        onValueChange={setPhone}
        autoComplete="tel"
        hint={t('fields.phoneHint')}
        invalid={invalidField === 'phone'}
        errorId={errorId}
        required
      />
      {children}
      <PlacePicker
        initial={{
          division: initial?.division ?? '',
          district: initial?.district ?? '',
          unit: initial?.unit ?? '',
          area: initial?.area ?? '',
        }}
        initialUnlisted={initial?.unlistedLocation === true}
        onArea={(area) => area?.postCode && setPostCode(area.postCode)}
        invalid={error === 'placeMissing'}
        errorId={errorId}
      />
      <TextField
        name="addressLine"
        label={t('fields.addressLine')}
        value={addressLine}
        onValueChange={setAddressLine}
        autoComplete="street-address"
        maxLength={MAX_ADDRESS_LINE_LENGTH}
        invalid={invalidField === 'addressLine'}
        errorId={errorId}
        required
      />
      <TextField
        name="postCode"
        inputMode="numeric"
        label={t('fields.postCode')}
        value={postCode}
        onValueChange={setPostCode}
        autoComplete="postal-code"
        maxLength={4}
        invalid={invalidField === 'postCode'}
        errorId={errorId}
      />
    </>
  );
}
