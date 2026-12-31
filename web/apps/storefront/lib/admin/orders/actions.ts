'use server';

import { refresh } from 'next/cache';

import type { OrderStatus } from '../../checkout/api';
import { staffCaller } from '../session';
import {
  STAFF_CALL_ERRORS,
  staffDone,
  staffError,
  staffErrorOf,
  type StaffActionState,
} from '../staffCall';
import { staffOrdersApi } from './api';
import { ORDER_FORM_ERRORS } from './copy';
import { ORDER_STATUSES, STAFF_NOTE_MAX_LENGTH } from './rules';

const field = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();

/** Moves an order to the status staff chose, with an optional note kept in its history. */
export async function transitionOrderAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const orderId = field(form, 'orderId');
  const status = field(form, 'status') as OrderStatus;
  const note = field(form, 'note');
  if (!orderId || !ORDER_STATUSES.includes(status)) {
    return staffError(ORDER_FORM_ERRORS.invalid);
  }
  if (note.length > STAFF_NOTE_MAX_LENGTH) {
    return staffError(ORDER_FORM_ERRORS.noteLong);
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffOrdersApi.transition(
    caller,
    orderId,
    status,
    note || null,
    // Only confirming asks for it; a tick left behind by another step says nothing.
    status === 'CONFIRMED' && form.get('calledCustomer') === 'on',
  );
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  refresh();
  return staffDone();
}
