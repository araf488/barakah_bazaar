'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';

import { staffCaller } from '../session';
import {
  STAFF_CALL_ERRORS,
  staffDone,
  staffError,
  staffErrorOf,
  type StaffActionState,
} from '../staffCall';
import { staffPromotionApi } from './api';
import { PROMOTION_FORM_ERRORS } from './copy';
import { parsePromotionForm } from './forms';
import { promotionPath } from './query';

/** Creates a promo code and opens it, so what was saved is what is on screen. */
export async function createPromotionAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const parsed = parsePromotionForm(form);
  if (!parsed.ok) {
    return staffError(parsed.message);
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffPromotionApi.create(caller, parsed.input);
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  redirect(promotionPath(result.data.id));
}

export async function updatePromotionAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const id = String(form.get('promotionId') ?? '').trim();
  const parsed = parsePromotionForm(form);
  if (!id || !parsed.ok) {
    return staffError(parsed.ok ? PROMOTION_FORM_ERRORS.invalid : parsed.message);
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffPromotionApi.update(caller, id, parsed.input);
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  refresh();
  return staffDone();
}
