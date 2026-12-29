import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';

import type { SlotToday } from '../../../lib/admin/dashboard/api';
import { SLOTS_COPY } from '../../../lib/admin/dashboard/copy';
import { formatMinutes, formatWindow } from '../../../lib/admin/dashboard/format';
import { canOpenSlots } from '../../../lib/admin/dashboard/rules';
import { slotPath } from '../../../lib/admin/delivery/query';
import { countLabel, fill } from '../../../lib/admin/plural';
import type { StaffRole } from '../../../lib/admin/roles';

const FULL = 100;

const percentBooked = ({ booked, capacity }: SlotToday): number =>
  capacity > 0 ? Math.min(FULL, Math.round((booked / capacity) * FULL)) : 0;

/** What is left to send, flagged once the slot is about to start or has started without it. */
function ToSend({ slot }: { slot: SlotToday }) {
  if (slot.atRisk) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        <TriangleAlert aria-hidden="true" size={13} />
        {countLabel(SLOTS_COPY.atRisk, slot.open)}
      </span>
    );
  }
  return (
    <span className="text-xs text-subtle">
      {slot.open > 0 ? fill(SLOTS_COPY.toSend, { count: slot.open }) : SLOTS_COPY.nothingToSend}
    </span>
  );
}

function SlotRow({ slot, isLinked }: { slot: SlotToday; isLinked: boolean }) {
  return (
    <li className="space-y-1.5 py-3 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3 text-sm text-ink">
        <p className="min-w-0 font-semibold break-words">
          {isLinked ? (
            <Link
              href={slotPath(slot.id)}
              prefetch={false}
              className="py-3.5 text-brand underline-offset-4 hover:underline"
            >
              {slot.label}
            </Link>
          ) : (
            slot.label
          )}
        </p>
        <p className="shrink-0 tabular-nums">
          {fill(SLOTS_COPY.booked, { booked: slot.booked, capacity: slot.capacity })}
        </p>
      </div>
      <p className="text-xs text-subtle">
        {formatWindow(slot.startMinute, slot.endMinute)}, {slot.warehouse}
      </p>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-brand/10">
        <div
          className="h-full rounded-full bg-brand"
          style={{ width: `${percentBooked(slot)}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <ToSend slot={slot} />
        <span className="text-xs text-subtle">
          {slot.minutesToCutoff > 0
            ? fill(SLOTS_COPY.closesIn, { time: formatMinutes(slot.minutesToCutoff) })
            : SLOTS_COPY.closed}
        </span>
      </div>
    </li>
  );
}

/** Today's delivery windows: how full each is, what is left to send and when ordering closes. */
export function SlotsCard({ slots, role }: { slots: readonly SlotToday[]; role: StaffRole }) {
  if (slots.length === 0) {
    return <p className="text-sm text-subtle">{SLOTS_COPY.empty}</p>;
  }
  return (
    <ul className="divide-y divide-border">
      {slots.map((slot) => (
        <SlotRow key={slot.id} slot={slot} isLinked={canOpenSlots(role)} />
      ))}
    </ul>
  );
}
