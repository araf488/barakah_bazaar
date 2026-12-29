import { checkEmail, FULL_NAME_MAX_LENGTH } from '../../auth/rules';
import { type Parsed, refuse, text } from '../stock/forms';
import type { NewCustomer } from './api';
import { CUSTOMER_FORM_ERRORS } from './copy';
import { EMAIL_MAX_LENGTH, LANGUAGES } from './rules';

// Reading the customer forms, making the API's checks first where the form can.

export const parseNewCustomerForm = (form: FormData): Parsed<NewCustomer> => {
  const fullName = text(form, 'fullName');
  if (!fullName || fullName.length > FULL_NAME_MAX_LENGTH) {
    return refuse(CUSTOMER_FORM_ERRORS.name);
  }
  const email = text(form, 'email');
  if (checkEmail(email) || email.length > EMAIL_MAX_LENGTH) {
    return refuse(CUSTOMER_FORM_ERRORS.email);
  }
  const preferredLanguage = LANGUAGES.find((known) => known === text(form, 'language'));
  if (!preferredLanguage) {
    return refuse(CUSTOMER_FORM_ERRORS.invalid);
  }
  return { ok: true, input: { email, fullName, preferredLanguage } };
};

export const parseEnabledForm = (form: FormData): Parsed<{ id: string; enabled: boolean }> => {
  const id = text(form, 'id');
  const enabled = text(form, 'enabled');
  if (!id || !['true', 'false'].includes(enabled)) {
    return refuse(CUSTOMER_FORM_ERRORS.invalid);
  }
  return { ok: true, input: { id, enabled: enabled === 'true' } };
};
