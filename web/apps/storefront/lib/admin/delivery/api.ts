import { cache } from 'react';

import { type CallerContext, callApiExplained } from '../../auth/api';
import type { Loaded } from '../orders/api';
import { readAsStaff } from '../read';
import type { Place } from './rules';

// The staff delivery routes (AdminDeliveryController in src/modules/delivery/delivery.controller.ts).
// Neither list is paged, and neither has a route for one: there are only ever a few of each.

/** What staff type in about a zone. */
export interface ZoneInput {
  nameEn: string;
  nameBn: string | null;
  /** 0: always free. */
  feePoysha: number;
  /** Baskets of this much or more deliver free. Null: never. */
  freeAbovePoysha: number | null;
  /** The whole set: a place left out is taken from the zone. */
  rules: Place[];
}

export interface DeliveryZone extends ZoneInput {
  id: string;
  /** Prices every address no zone names. The API keeps exactly one. */
  isDefault: boolean;
  isActive: boolean;
}

/** What an order was promised with its slot. The API keeps it while orders are open. */
export interface SlotPromise {
  warehouseId: string;
  /** Minutes from midnight in Dhaka. */
  startMinute: number;
  /** Up to 1440, the end of the day. */
  endMinute: number;
  /** 0 is Sunday. */
  daysOfWeek: number[];
}

/** What may change whatever is booked. */
export interface SlotTerms {
  labelEn: string;
  labelBn: string | null;
  /** Orders it takes in a day. */
  capacity: number;
  /** Ordering closes this many minutes before it starts. */
  cutoffMinutes: number;
}

export interface SlotInput extends SlotPromise, SlotTerms {
  /** Whether the van keeps chilled and frozen items cold. */
  supportsPerishable: boolean;
}

export interface DeliverySlot extends SlotInput {
  id: string;
  isActive: boolean;
  /** Orders in it still to be delivered, late ones too. */
  openOrders: number;
}

const ZONES = '/admin/delivery/zones';
const SLOTS = `${ZONES}/slots`;
const enc = encodeURIComponent;

export const listZones = cache((): Promise<Loaded<DeliveryZone[]>> =>
  readAsStaff<DeliveryZone[]>(ZONES),
);

/** Every hub's slots, those switched off too. */
export const listSlots = cache((): Promise<Loaded<DeliverySlot[]>> =>
  readAsStaff<DeliverySlot[]>(SLOTS),
);

/** A change sends only what it changes; the API leaves the rest as it is. */
export const staffDeliveryApi = {
  createZone: (caller: CallerContext, input: ZoneInput) =>
    callApiExplained<DeliveryZone>('POST', ZONES, caller, input),
  updateZone: (
    caller: CallerContext,
    id: string,
    change: Partial<ZoneInput & Pick<DeliveryZone, 'isActive' | 'isDefault'>>,
  ) => callApiExplained<DeliveryZone>('PATCH', `${ZONES}/${enc(id)}`, caller, change),
  createSlot: (caller: CallerContext, input: SlotInput) =>
    callApiExplained<DeliverySlot>('POST', SLOTS, caller, input),
  updateSlot: (
    caller: CallerContext,
    id: string,
    change: Partial<SlotInput & Pick<DeliverySlot, 'isActive'>>,
  ) => callApiExplained<DeliverySlot>('PATCH', `${SLOTS}/${enc(id)}`, caller, change),
};
