import type { AddressInput } from './api';
import { normalizePhone } from './rules';

/** One field of a submitted form, trimmed. */
export const formField = (form: FormData, name: string): string =>
  String(form.get(name) ?? '').trim();

/** Who takes a delivery and where, as `AddressFields` submits it. Empty optional fields are left out. */
export const addressFieldsOf = (form: FormData): Omit<AddressInput, 'label'> => {
  const area = formField(form, 'area');
  const postCode = formField(form, 'postCode');
  return {
    recipientName: formField(form, 'recipientName'),
    phone: normalizePhone(formField(form, 'phone')),
    division: formField(form, 'division'),
    district: formField(form, 'district'),
    unit: formField(form, 'unit'),
    addressLine: formField(form, 'addressLine'),
    ...(area ? { area } : {}),
    ...(postCode ? { postCode } : {}),
    ...(form.get('unlistedLocation') === 'on' ? { unlistedLocation: true } : {}),
  };
};
