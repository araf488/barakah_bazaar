'use server';

import { refresh } from 'next/cache';

import { takaToPoysha } from '../orders/rules';
import { staffCaller } from '../session';
import {
  STAFF_CALL_ERRORS,
  staffDone,
  staffError,
  staffErrorOf,
  type StaffActionState,
} from '../staffCall';
import { type ClaimOutcome, staffPaymentsApi } from './api';
import { ORDER_PAYMENT_COPY, PAYMENT_FORM_ERRORS } from './copy';
import { PAYMENT_NOTE_MAX_LENGTH, REFUND_TRX_ID_MAX_LENGTH } from './rules';

const field = (form: FormData, name: string): string => String(form.get(name) ?? '').trim();

const CLAIM_OUTCOMES: readonly ClaimOutcome[] = ['refunded', 'not-refunded'];

/**
 * An optional taka amount: empty is `null` (the API's "everything"), a valid amount is poysha,
 * and anything else is `undefined`, a refusal.
 */
const optionalAmount = (value: string): number | null | undefined => {
  if (!value) {
    return null;
  }
  const poysha = takaToPoysha(value);
  return poysha && poysha > 0 ? poysha : undefined;
};

/** The shared front half of the two money writes: order, amount and text, checked. */
const moneyInput = (
  form: FormData,
  textField: string,
): { orderId: string; amount: number | null; text: string } | StaffActionState => {
  const orderId = field(form, 'orderId');
  const amount = optionalAmount(field(form, 'amount'));
  const text = field(form, textField);
  if (!orderId) {
    return staffError(PAYMENT_FORM_ERRORS.invalid);
  }
  if (amount === undefined) {
    return staffError(PAYMENT_FORM_ERRORS.amount);
  }
  if (text.length > PAYMENT_NOTE_MAX_LENGTH) {
    return staffError(PAYMENT_FORM_ERRORS.noteLong);
  }
  return { orderId, amount, text };
};

const isState = (value: object): value is StaffActionState => 'status' in value;

/** Records the cash a rider brought back; an empty amount is the whole balance. */
export async function collectCashAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const input = moneyInput(form, 'note');
  if (isState(input)) {
    return input;
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffPaymentsApi.collectCash(
    caller,
    input.orderId,
    input.amount,
    input.text || null,
  );
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  refresh();
  return staffDone();
}

/** Sends money back; an empty amount refunds everything received in the order's method. */
export async function refundOrderAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const input = moneyInput(form, 'reason');
  if (isState(input)) {
    return input;
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffPaymentsApi.refund(
    caller,
    input.orderId,
    input.amount,
    input.text || null,
  );
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  refresh();
  // The provider has only accepted it: saying "recorded" would read as money already returned.
  return result.data.status === 'PENDING'
    ? staffDone(ORDER_PAYMENT_COPY.refundAccepted)
    : staffDone();
}

/** Lets an order go ahead whose payment the provider warned about. */
export async function approvePaymentAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const orderId = field(form, 'orderId');
  if (!orderId) {
    return staffError(PAYMENT_FORM_ERRORS.invalid);
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffPaymentsApi.approve(caller, orderId);
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  refresh();
  return staffDone();
}

/** Settles a stuck online refund after staff checked the provider's merchant portal. */
export async function resolveClaimAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const claimId = field(form, 'claimId');
  const outcome = field(form, 'outcome') as ClaimOutcome;
  const trxId = field(form, 'refundTransactionId');
  if (!claimId || !CLAIM_OUTCOMES.includes(outcome)) {
    return staffError(PAYMENT_FORM_ERRORS.invalid);
  }
  if (trxId.length > REFUND_TRX_ID_MAX_LENGTH) {
    return staffError(PAYMENT_FORM_ERRORS.trxIdLong);
  }
  if (trxId && outcome === 'not-refunded') {
    return staffError(PAYMENT_FORM_ERRORS.trxIdNotApplicable);
  }
  const caller = await staffCaller();
  if (!caller) {
    return staffError(STAFF_CALL_ERRORS.signedOut);
  }
  const result = await staffPaymentsApi.resolveClaim(caller, claimId, outcome, trxId || null);
  if (!result.ok) {
    return staffError(staffErrorOf(result.status, result.message));
  }
  refresh();
  return staffDone();
}
