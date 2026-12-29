'use server';

import { redirect } from 'next/navigation';

import type { StaffActionState } from '../staffCall';
import { send, sendForm } from '../stock/send';
import { staffCustomerApi } from './api';
import { parseEnabledForm, parseNewCustomerForm } from './forms';
import { newCustomerHref } from './query';

/** Opens an account and goes to its page, which says whether the customer was emailed. */
export async function createCustomerAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const sent = await sendForm(parseNewCustomerForm(form), staffCustomerApi.create);
  if (!sent.ok) {
    return sent.state;
  }
  redirect(newCustomerHref(sent.data.user.id, sent.data.passwordSetupEmailQueued));
}

/** Disables an account or enables it again. Either is safe to send twice. */
export async function setAccountEnabledAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseEnabledForm(form), (caller, { id, enabled }) =>
    staffCustomerApi.setEnabled(caller, id, enabled),
  );
}
