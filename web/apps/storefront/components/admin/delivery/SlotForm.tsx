'use client';

import { useActionState, useId } from 'react';

import { createSlotAction, updateSlotAction } from '../../../lib/admin/delivery/actions';
import type { DeliverySlot } from '../../../lib/admin/delivery/api';
import { daysText, slotTime } from '../../../lib/admin/delivery/format';
import {
  DELIVERY_NAME_MAX_LENGTH,
  minuteToTime,
  WEEK_DAYS,
} from '../../../lib/admin/delivery/rules';
import { PROMISE_COPY, SLOT_COPY } from '../../../lib/admin/delivery/slotCopy';
import { countLabel, fill } from '../../../lib/admin/plural';
import { IDLE } from '../../../lib/admin/staffCall';
import type { Hub } from '../../../lib/admin/stock/api';
import { submitKeepingChoices } from '../../checkout/submitKeepingChoices';
import { Fact, Facts } from '../AccountParts';
import { AdminCheckbox, AdminInput, AdminSelect, AdminSubmit } from '../fields';
import { StaffNotice } from '../StaffNotice';
import { FIELDSET, LEGEND, WIDE } from './parts';

const EVERY_DAY: readonly number[] = WEEK_DAYS.map((day) => day.value);

const hubLabel = (hub: Hub): string =>
  hub.isActive ? hub.nameEn : fill(SLOT_COPY.hubClosedOption, { name: hub.nameEn });

function DayFields({ chosen }: { chosen: readonly number[] }) {
  return (
    <fieldset className={WIDE}>
      <legend className="mb-1 text-sm font-semibold text-ink">{SLOT_COPY.days}</legend>
      <div className="flex flex-wrap gap-x-6">
        {WEEK_DAYS.map((day) => (
          <AdminCheckbox
            key={day.value}
            label={day.name}
            name="day"
            value={String(day.value)}
            defaultChecked={chosen.includes(day.value)}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** The hub, the time and the days, while nobody has been promised them. */
function PromiseFields({
  slot,
  hubs,
  hubId,
}: {
  slot: DeliverySlot | undefined;
  hubs: readonly Hub[];
  hubId: string | undefined;
}) {
  return (
    <fieldset className={FIELDSET}>
      <legend className={LEGEND}>{SLOT_COPY.whenHeading}</legend>
      <AdminSelect
        label={SLOT_COPY.hub}
        name="hub"
        defaultValue={slot?.warehouseId ?? hubId}
        options={hubs.map((hub) => ({ value: hub.id, label: hubLabel(hub) }))}
        placeholder={SLOT_COPY.hubPlaceholder}
        required
        className={WIDE}
      />
      <AdminInput
        type="time"
        label={SLOT_COPY.start}
        name="start"
        defaultValue={slot ? minuteToTime(slot.startMinute) : ''}
        required
      />
      <AdminInput
        type="time"
        label={SLOT_COPY.end}
        name="end"
        defaultValue={slot ? minuteToTime(slot.endMinute) : ''}
        hint={SLOT_COPY.endHint}
        required
      />
      <DayFields chosen={slot?.daysOfWeek ?? EVERY_DAY} />
    </fieldset>
  );
}

/** What the orders in the slot were promised, to read only. */
function PromiseFacts({ slot, hubs }: { slot: DeliverySlot; hubs: readonly Hub[] }) {
  const hub = hubs.find((known) => known.id === slot.warehouseId);
  return (
    <Facts id="slot-promise" heading={PROMISE_COPY.heading}>
      <input type="hidden" name="promised" value="true" />
      <p className={`text-sm text-subtle ${WIDE}`}>
        {countLabel(PROMISE_COPY.intro, slot.openOrders)}
      </p>
      <Fact label={PROMISE_COPY.time}>{slotTime(slot)}</Fact>
      <Fact label={PROMISE_COPY.days}>{daysText(slot.daysOfWeek)}</Fact>
      {hub ? <Fact label={PROMISE_COPY.hub}>{hubLabel(hub)}</Fact> : null}
      {slot.supportsPerishable ? (
        <Fact label={PROMISE_COPY.cold}>{PROMISE_COPY.coldYes}</Fact>
      ) : null}
    </Facts>
  );
}

function ColdField({ isCold }: { isCold: boolean }) {
  const hintId = useId();
  return (
    <div role="group" aria-describedby={hintId} className={WIDE}>
      <AdminCheckbox label={SLOT_COPY.cold} name="cold" defaultChecked={isCold} />
      <p id={hintId} className="text-xs text-subtle">
        {SLOT_COPY.coldHint}
      </p>
    </div>
  );
}

function OrderFields({
  slot,
  canSetCold,
}: {
  slot: DeliverySlot | undefined;
  canSetCold: boolean;
}) {
  return (
    <fieldset className={FIELDSET}>
      <legend className={LEGEND}>{SLOT_COPY.ordersHeading}</legend>
      <AdminInput
        label={SLOT_COPY.capacity}
        name="capacity"
        defaultValue={slot ? String(slot.capacity) : ''}
        inputMode="numeric"
        hint={slot ? SLOT_COPY.capacityHint : undefined}
        required
      />
      <AdminInput
        label={SLOT_COPY.cutoff}
        name="cutoff"
        defaultValue={String(slot?.cutoffMinutes ?? 0)}
        inputMode="numeric"
        hint={SLOT_COPY.cutoffHint}
        required
      />
      {canSetCold ? <ColdField isCold={slot?.supportsPerishable ?? false} /> : null}
    </fieldset>
  );
}

/** A new slot (no `slot`), or an existing one. With open orders in it, their promise is fixed. */
export function SlotForm({
  slot,
  hubs,
  hubId,
}: {
  slot?: DeliverySlot | undefined;
  /** The hubs it may belong to. */
  hubs: readonly Hub[];
  /** Chosen to begin with, for a new slot. */
  hubId?: string | undefined;
}) {
  const [state, action, pending] = useActionState(slot ? updateSlotAction : createSlotAction, IDLE);
  const isPromised = slot !== undefined && slot.openOrders > 0;
  return (
    <form
      action={action}
      onSubmit={(event) => submitKeepingChoices(event, action)}
      noValidate
      className="space-y-5"
    >
      {slot ? <input type="hidden" name="id" value={slot.id} /> : null}
      {isPromised ? <PromiseFacts slot={slot} hubs={hubs} /> : null}
      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{SLOT_COPY.nameHeading}</legend>
        <AdminInput
          label={SLOT_COPY.nameEn}
          name="nameEn"
          defaultValue={slot?.labelEn}
          maxLength={DELIVERY_NAME_MAX_LENGTH}
          hint={SLOT_COPY.nameHint}
          required
        />
        <AdminInput
          label={SLOT_COPY.nameBn}
          name="nameBn"
          defaultValue={slot?.labelBn ?? ''}
          maxLength={DELIVERY_NAME_MAX_LENGTH}
        />
      </fieldset>
      {isPromised ? null : <PromiseFields slot={slot} hubs={hubs} hubId={hubId} />}
      <OrderFields slot={slot} canSetCold={!isPromised || !slot.supportsPerishable} />
      <StaffNotice state={state} done={SLOT_COPY.saved} />
      <AdminSubmit
        label={slot ? SLOT_COPY.save : SLOT_COPY.create}
        pending={slot ? SLOT_COPY.saving : SLOT_COPY.creating}
        busy={pending}
      />
    </form>
  );
}
