'use server';

import { redirect } from 'next/navigation';

import type { StaffActionState } from '../staffCall';
import { staffHubApi } from './api';
import { parseHubEditForm, parseHubForm, parseHubStatusForm } from './hubForms';
import { hubPath } from './query';
import { send, sendForm } from './send';

/** Adds a hub and opens its page, so what was saved is what is on screen. */
export async function createHubAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const sent = await sendForm(parseHubForm(form), staffHubApi.create);
  if (!sent.ok) {
    return sent.state;
  }
  redirect(hubPath(sent.data.id));
}

export async function updateHubAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseHubEditForm(form), (caller, { hubId, hub }) =>
    staffHubApi.update(caller, hubId, hub),
  );
}

/** Closes a hub, or opens it again. Either is safe to send twice. */
export async function setHubOpenAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseHubStatusForm(form), (caller, { hubId, open }) =>
    open ? staffHubApi.reopen(caller, hubId) : staffHubApi.close(caller, hubId),
  );
}
