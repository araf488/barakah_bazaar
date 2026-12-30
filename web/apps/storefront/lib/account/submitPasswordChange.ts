import { refresh } from 'next/cache';

import type { CallerContext } from '../auth/api';
import {
  checkPasswordChange,
  type PasswordChangeError,
  passwordChangeErrorOf,
} from './passwordChange';
import { securityApi } from './security';

// What the customer's and the staff's change-password actions share. Not an actions file itself:
// everything exported from one can be called from the browser.

export type PasswordChangeState =
  | { status: 'idle' }
  | { status: 'changed'; at: number }
  | { status: 'error'; error: PasswordChangeError; at: number };

/** Passwords are never trimmed: a trailing space is a character the user chose. */
const secret = (form: FormData, name: string): string => String(form.get(name) ?? '');

const refused = (error: PasswordChangeError): PasswordChangeState => ({
  status: 'error',
  error,
  at: Date.now(),
});

/**
 * Changes the password after checking the current one. The API ends every other session and
 * keeps this one, so the device list is drawn again without them.
 */
export const submitPasswordChange = async (
  form: FormData,
  callerOf: () => Promise<CallerContext | null>,
): Promise<PasswordChangeState> => {
  const currentPassword = secret(form, 'currentPassword');
  const newPassword = secret(form, 'newPassword');
  const confirmPassword = secret(form, 'confirmPassword');
  const invalid = checkPasswordChange({ currentPassword, newPassword, confirmPassword });
  if (invalid) {
    return refused(invalid);
  }
  const caller = await callerOf();
  if (!caller) {
    return refused('signedOut');
  }
  const result = await securityApi.changePassword(caller, { currentPassword, newPassword });
  if (!result.ok) {
    return refused(passwordChangeErrorOf(result.status, result.message));
  }
  refresh();
  return { status: 'changed', at: Date.now() };
};
