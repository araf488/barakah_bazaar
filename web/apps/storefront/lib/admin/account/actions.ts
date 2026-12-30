'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { securityApi } from '../../account/security';
import { type PasswordChangeState, submitPasswordChange } from '../../account/submitPasswordChange';
import type { AuthResult, CallerContext, ExplainedResult } from '../../auth/api';
import { clearStaffSession } from '../cookies';
import { ADMIN_ROUTES } from '../routes';
import { staffCaller } from '../session';
import type { StaffActionState } from '../staffCall';
import { parseIdForm } from '../staff/forms';
import { send, sendForm } from '../stock/send';
import { staffProfileApi } from './api';
import { parseProfileForm } from './forms';

const STATUS_UNAUTHORIZED = 401;
const STATUS_NOT_FOUND = 404;

/** Saves the staff member's own name and phone; the portal redraws with the new name. */
export async function saveProfileAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseProfileForm(form), staffProfileApi.update);
}

export async function changeStaffPasswordAction(
  _prev: PasswordChangeState,
  form: FormData,
): Promise<PasswordChangeState> {
  return submitPasswordChange(form, staffCaller);
}

/** An answer without words of its own; `settled` is the status that means it was done already. */
const orAlready = async (
  call: Promise<AuthResult<unknown>>,
  settled: number,
): Promise<ExplainedResult<undefined>> => {
  const result = await call;
  return result.ok || result.status === settled
    ? { ok: true, data: undefined }
    : { ok: false, status: result.status, message: null };
};

const endDevice = (caller: CallerContext, { id }: { id: string }) =>
  orAlready(securityApi.endSession(caller, id), STATUS_NOT_FOUND);

const endEveryDevice = (caller: CallerContext) =>
  orAlready(securityApi.endAllSessions(caller), STATUS_UNAUTHORIZED);

/** Signs one other device out. One that has already gone counts as done. */
export async function endDeviceAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseIdForm(form), endDevice);
}

/** Signs every device out, this one included, and goes to sign-in. */
export async function endEveryDeviceAction(): Promise<StaffActionState> {
  const sent = await sendForm({ ok: true, input: undefined }, endEveryDevice);
  if (!sent.ok) {
    return sent.state;
  }
  clearStaffSession(await cookies());
  redirect(ADMIN_ROUTES.signIn);
}
