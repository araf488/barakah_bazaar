'use server';

import { redirect } from 'next/navigation';

import type { StaffActionState } from '../staffCall';
import { send, sendForm } from '../stock/send';
import { staffDeliveryApi } from './api';
import {
  parseMakeDefaultForm,
  parseSlotEditForm,
  parseSlotForm,
  parseSwitchForm,
  parseZoneEditForm,
  parseZoneForm,
} from './forms';
import { slotPath, zonePath } from './query';

/** Adds a zone and opens its page, so what was saved is what is on screen. */
export async function createZoneAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const sent = await sendForm(parseZoneForm(form), staffDeliveryApi.createZone);
  if (!sent.ok) {
    return sent.state;
  }
  redirect(zonePath(sent.data.id));
}

export async function updateZoneAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseZoneEditForm(form), (caller, [id, zone]) =>
    staffDeliveryApi.updateZone(caller, id, zone),
  );
}

/** Switches a zone on or off. Off is refused for the default zone. */
export async function switchZoneAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseSwitchForm(form), (caller, [id, change]) =>
    staffDeliveryApi.updateZone(caller, id, change),
  );
}

/** Makes a zone the default, taking that from the one that was. */
export async function makeDefaultZoneAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseMakeDefaultForm(form), (caller, [id, change]) =>
    staffDeliveryApi.updateZone(caller, id, change),
  );
}

/** Adds a slot and opens its page. */
export async function createSlotAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  const sent = await sendForm(parseSlotForm(form), staffDeliveryApi.createSlot);
  if (!sent.ok) {
    return sent.state;
  }
  redirect(slotPath(sent.data.id));
}

export async function updateSlotAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseSlotEditForm(form), (caller, [id, slot]) =>
    staffDeliveryApi.updateSlot(caller, id, slot),
  );
}

export async function switchSlotAction(
  _prev: StaffActionState,
  form: FormData,
): Promise<StaffActionState> {
  return send(parseSwitchForm(form), (caller, [id, change]) =>
    staffDeliveryApi.updateSlot(caller, id, change),
  );
}
