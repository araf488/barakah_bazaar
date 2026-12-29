import { Plus } from 'lucide-react';
import Link from 'next/link';

import type { DeliverySlot } from '../../../lib/admin/delivery/api';
import { closesText, daysText, slotTime } from '../../../lib/admin/delivery/format';
import {
  NEW_SLOT_PATH,
  newSlotHref,
  slotPath,
  SLOTS_PATH,
} from '../../../lib/admin/delivery/query';
import { SLOTS_COPY } from '../../../lib/admin/delivery/slotCopy';
import type { Loaded } from '../../../lib/admin/orders/api';
import { countLabel, fill } from '../../../lib/admin/plural';
import type { Hub } from '../../../lib/admin/stock/api';
import { PRIMARY_LINK, QUIET_BUTTON } from '../fields';
import { EmptyList, LoadFailed, Pill } from '../stock/parts';
import { DeliveryTabs } from './DeliveryTabs';
import { ListPage } from './parts';

function SlotRow({ slot }: { slot: DeliverySlot }) {
  return (
    <li>
      <Link
        href={slotPath(slot.id)}
        className="grid gap-x-6 gap-y-1 rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-brand sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
      >
        <span className="min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-ink tabular-nums">{slotTime(slot)}</span>
            <span className="min-w-0 text-sm break-words text-ink">{slot.labelEn}</span>
            {slot.isActive ? null : <Pill tone="quiet">{SLOTS_COPY.off}</Pill>}
            {slot.supportsPerishable ? <Pill tone="quiet">{SLOTS_COPY.cold}</Pill> : null}
          </span>
          <span className="block text-sm text-ink">{daysText(slot.daysOfWeek)}</span>
          <span className="block text-xs text-subtle">{closesText(slot.cutoffMinutes)}</span>
        </span>
        <span className="flex flex-wrap gap-x-3 text-sm tabular-nums sm:block sm:text-right">
          <span className="block font-semibold text-ink">
            {countLabel(SLOTS_COPY.capacity, slot.capacity)}
          </span>
          {slot.openOrders > 0 ? (
            <span className="block text-subtle">
              {countLabel(SLOTS_COPY.open, slot.openOrders)}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

/** One hub and its slots in the order of the day. */
function HubSlots({ hub, slots }: { hub: Hub; slots: readonly DeliverySlot[] }) {
  const headingId = `hub-${hub.id}`;
  const inOrder = [...slots].sort((a, b) => a.startMinute - b.startMinute);
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2
            id={headingId}
            className="min-w-0 font-display text-xl font-semibold break-words text-ink"
          >
            {hub.nameEn}
          </h2>
          {hub.isActive ? null : <Pill tone="quiet">{SLOTS_COPY.hubClosed}</Pill>}
        </div>
        {hub.isActive ? (
          <Link
            href={newSlotHref(hub.id)}
            aria-label={fill(SLOTS_COPY.addFor, { hub: hub.nameEn })}
            className={QUIET_BUTTON}
          >
            <Plus aria-hidden="true" size={16} />
            {SLOTS_COPY.add}
          </Link>
        ) : null}
      </div>
      {hub.isActive && !slots.some((slot) => slot.isActive) ? (
        <p className="text-sm text-subtle">{SLOTS_COPY.noneOn}</p>
      ) : null}
      {inOrder.length > 0 ? (
        <ul className="space-y-1.5">
          {inOrder.map((slot) => (
            <SlotRow key={slot.id} slot={slot} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Results({ slots, hubs }: { slots: Loaded<DeliverySlot[]>; hubs: Loaded<Hub[]> }) {
  if (!slots.ok || !hubs.ok) {
    return <LoadFailed message={SLOTS_COPY.loadError} retryHref={SLOTS_PATH} />;
  }
  const slotsOf = (hub: Hub) => slots.data.filter((slot) => slot.warehouseId === hub.id);
  // A closed hub with no slots has nothing to show or to do here.
  const shown = [
    ...hubs.data.filter((hub) => hub.isActive),
    ...hubs.data.filter((hub) => !hub.isActive && slotsOf(hub).length > 0),
  ];
  if (shown.length === 0) {
    return <EmptyList message={SLOTS_COPY.noHubs} />;
  }
  return (
    <div className="space-y-8">
      {shown.map((hub) => (
        <HubSlots key={hub.id} hub={hub} slots={slotsOf(hub)} />
      ))}
    </div>
  );
}

/** Every delivery slot under the hub whose van runs it, the open hubs first. */
export function SlotsView({ slots, hubs }: { slots: Loaded<DeliverySlot[]>; hubs: Loaded<Hub[]> }) {
  return (
    <ListPage
      title={SLOTS_COPY.title}
      count={slots.ok ? countLabel(SLOTS_COPY.count, slots.data.length) : null}
      add={
        <Link href={NEW_SLOT_PATH} className={PRIMARY_LINK}>
          <Plus aria-hidden="true" size={16} />
          {SLOTS_COPY.add}
        </Link>
      }
      tabs={<DeliveryTabs current="slots" />}
      intro={SLOTS_COPY.intro}
    >
      <Results slots={slots} hubs={hubs} />
    </ListPage>
  );
}
