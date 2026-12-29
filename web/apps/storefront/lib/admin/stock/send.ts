import { refresh } from 'next/cache';

import type { CallerContext, ExplainedResult } from '../../auth/api';
import { staffCaller } from '../session';
import {
  STAFF_CALL_ERRORS,
  type StaffActionState,
  staffDone,
  staffError,
  staffErrorOf,
} from '../staffCall';
import type { Parsed } from './forms';

// What the stock pages' actions share. Not an actions file itself: everything exported from one
// can be called from the browser.

type Sent<R> = { ok: true; data: R } | { ok: false; state: StaffActionState };

/** Sends what a form was read as, as the staff member signed in. */
export const sendForm = async <T, R>(
  parsed: Parsed<T>,
  call: (caller: CallerContext, input: T) => Promise<ExplainedResult<R>>,
  errorOf: (status: number, message: string | null) => string = staffErrorOf,
): Promise<Sent<R>> => {
  if (!parsed.ok) {
    return { ok: false, state: staffError(parsed.message) };
  }
  const caller = await staffCaller();
  if (!caller) {
    return { ok: false, state: staffError(STAFF_CALL_ERRORS.signedOut) };
  }
  const result = await call(caller, parsed.input);
  return result.ok
    ? { ok: true, data: result.data }
    : { ok: false, state: staffError(errorOf(result.status, result.message)) };
};

/** The same, redrawing the page once it is saved. */
export const send = async <T>(
  ...args: Parameters<typeof sendForm<T, unknown>>
): Promise<StaffActionState> => {
  const sent = await sendForm(...args);
  if (!sent.ok) {
    return sent.state;
  }
  refresh();
  return staffDone();
};
