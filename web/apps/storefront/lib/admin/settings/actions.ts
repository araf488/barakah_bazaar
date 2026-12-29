'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { clearStaffSession } from '../cookies';
import { afterTwoStepOn } from '../routes';
import { type StaffActionState, staffErrorOf } from '../staffCall';
import { send, sendForm } from '../stock/send';
import { authSettingsApi } from './api';
import { SETTINGS_ERRORS } from './copy';
import { parseLifetimesForm, parseTwoStepForm } from './forms';
import { SETTINGS_PATH } from './query';

const STATUS_CONFLICT = 409;

const errorOf = (status: number, message: string | null): string =>
  status === STATUS_CONFLICT ? SETTINGS_ERRORS.stale : staffErrorOf(status, message);

export async function saveLifetimesAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseLifetimesForm(form), authSettingsApi.update, errorOf);
}

export async function makeTwoStepOptionalAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseTwoStepForm(form, false), authSettingsApi.update, errorOf);
}

/** Requires two-step sign-in. The API ends every staff session with it, this one included. */
export async function requireTwoStepAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const sent = await sendForm(parseTwoStepForm(form, true), authSettingsApi.update, errorOf);
  if (!sent.ok) {
    return sent.state;
  }
  clearStaffSession(await cookies());
  redirect(afterTwoStepOn(SETTINGS_PATH));
}
