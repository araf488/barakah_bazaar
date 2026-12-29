'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';

import type { CallerContext, ExplainedResult } from '../../auth/api';
import { isStaffRole } from '../roles';
import { type StaffActionState, staffDone, staffError } from '../staffCall';
import type { Parsed } from '../stock/forms';
import { send, sendForm } from '../stock/send';
import { type InvitationSent, staffApi } from './api';
import { INVITE_COPY } from './copy';
import { parseIdForm, parseInviteForm, parseRoleForm } from './forms';
import { type InvitationState, linkOf } from './invitationState';
import { madeCustomerHref, madeStaffHref } from './query';

/**
 * Changes a role. Staff and customers have separate pages, so an account that crosses over is
 * followed to its new one.
 */
export async function changeRoleAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const parsed = parseRoleForm(form);
  const sent = await sendForm(parsed, staffApi.changeRole);
  if (!sent.ok) {
    return sent.state;
  }
  const { id, role } = sent.data;
  const wasStaff = parsed.ok && isStaffRole(parsed.input.from);
  if (wasStaff === isStaffRole(role)) {
    refresh();
    return staffDone();
  }
  redirect(isStaffRole(role) ? madeStaffHref(id) : madeCustomerHref(id));
}

/** Ends every session of a staff member. */
export async function signOutStaffAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseIdForm(form), staffApi.signOut);
}

/** Clears a staff member's two-step sign-in, and ends their sessions. */
export async function resetTwoStepAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseIdForm(form), staffApi.resetTwoStep);
}

/** Sends, redraws the list, and says how the link gets to the person invited. */
const deliver = async <T>(
  parsed: Parsed<T>,
  call: (caller: CallerContext, input: T) => Promise<ExplainedResult<InvitationSent>>,
): Promise<InvitationState> => {
  const sent = await sendForm(parsed, call);
  if (!sent.ok) {
    return sent.state;
  }
  refresh();
  const link = linkOf(sent.data);
  if (link) {
    return { status: 'link', at: Date.now(), link };
  }
  return sent.data.emailSent ? staffDone() : staffError(INVITE_COPY.notEmailed);
};

export async function inviteStaffAction(
  _prev: InvitationState,
  form: FormData,
): Promise<InvitationState> {
  return deliver(parseInviteForm(form), staffApi.invite);
}

/** A new link for an open invitation. The one before it stops working. */
export async function resendInvitationAction(
  _prev: InvitationState,
  form: FormData,
): Promise<InvitationState> {
  return deliver(parseIdForm(form), staffApi.resend);
}

export async function withdrawInvitationAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseIdForm(form), staffApi.withdraw);
}
