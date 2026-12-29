import { formatPoysha } from '@barakah/ui';

import { formatOrderDate } from '../../orders/format';
import { PRICING_MODE_LABELS, STORAGE_TYPE_LABELS } from '../catalog/copy';
import { clockTime, formatTime } from '../dashboard/format';
import { daysText, placeText } from '../delivery/format';
import type { Place } from '../delivery/rules';
import { durationText } from '../durations';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from '../orders/copy';
import { fill } from '../plural';
import { PROMOTION_TYPE_LABELS } from '../promotions/copy';
import { roleLabel } from '../staff/copy';
import type { AuditNames } from './api';
import { ENTRY_COPY, FIELD_LABELS, REASON_LABELS } from './copy';

// How a recorded value reads. What it is follows from its field's name, as the API writes it:
// money ends in `Poysha`, a moment in `At`, a length of time in `Minutes`.

const LOCALE = 'en';
const MINUTES_PER_HOUR = 60;

/** The side of the change a value is from: a discount is only a number without its type. */
type Side = Readonly<Record<string, unknown>>;
type Names = AuditNames['byId'];

type Reader = (value: unknown, side: Side, names: Names) => string | undefined;

const isRecord = (value: unknown): value is Side =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isBlank = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);

/** "Low stock level" from `lowStockLevel`, "Not refunded" from `not-refunded`. */
const humanise = (name: string): string => {
  const words = name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

export const fieldLabel = (field: string): string => FIELD_LABELS[field] ?? humanise(field);

export const momentText = (iso: string): string =>
  fill(ENTRY_COPY.when, {
    date: formatOrderDate(iso, LOCALE),
    time: formatTime(new Date(iso)),
  });

/** A reader for numbers, and one for text: anything else is left to the general rule. */
const number =
  (read: (value: number) => string): Reader =>
  (value) =>
    typeof value === 'number' ? read(value) : undefined;
const text =
  (read: (value: string) => string): Reader =>
  (value) =>
    typeof value === 'string' ? read(value) : undefined;

const moment: Reader = (value) =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? momentText(value) : undefined;

const choice = (labels: Readonly<Record<string, string>>): Reader =>
  text((value) => labels[value] ?? humanise(value));

const storageText = (type: unknown): string =>
  STORAGE_TYPE_LABELS[type as keyof typeof STORAGE_TYPE_LABELS] ?? String(type);

const money = number((poysha) => formatPoysha(poysha, LOCALE));
const minuteOfDay = number(clockTime);
const hours = number((value) => durationText(value * MINUTES_PER_HOUR));

const named: Reader = (value, _side, names) =>
  typeof value === 'string' ? names[value] : undefined;

const DISCOUNTS: Readonly<Record<string, Reader>> = {
  PERCENTAGE: number((value) => `${value}%`),
  FIXED_AMOUNT: money,
};

/** "Miniket Rice 5 kg (RICE-5): ৳450" for each pack of an imported product. */
const packs: Reader = (value) =>
  Array.isArray(value)
    ? value
        .filter(isRecord)
        .map(
          ({ nameEn, sku, pricePoysha }) =>
            `${String(nameEn)} (${String(sku)}): ${formatPoysha(Number(pricePoysha), LOCALE)}`,
        )
        .join('; ')
    : undefined;

const BY_FIELD: Readonly<Record<string, Reader>> = {
  acceptedBy: named,
  daysOfWeek: (value) => (Array.isArray(value) ? daysText(value as number[]) : undefined),
  emailVerificationGraceHours: hours,
  endMinute: minuteOfDay,
  healedFallbacks: (value) =>
    Array.isArray(value) ? value.map((field) => fieldLabel(String(field))).join(', ') : undefined,
  invitedBy: named,
  method: choice(PAYMENT_METHOD_LABELS),
  orderPaymentStatus: choice(PAYMENT_STATUS_LABELS),
  outcome: choice({}),
  pricingMode: choice(PRICING_MODE_LABELS),
  reason: choice(REASON_LABELS),
  refreshReuseGraceSeconds: number((value) => `${value} seconds`),
  revokedBy: named,
  role: text((value) => roleLabel(value as Parameters<typeof roleLabel>[0])),
  rules: (value) => (Array.isArray(value) ? placesText(value as Place[]) : undefined),
  shelfLifeHours: hours,
  startMinute: minuteOfDay,
  status: choice({}),
  storageType: choice(STORAGE_TYPE_LABELS),
  type: choice(PROMOTION_TYPE_LABELS),
  value: (value, side, names) => DISCOUNTS[String(side.type)]?.(value, side, names),
  variants: packs,
};

/** Tried in order for a field with no reader of its own. */
const BY_ENDING: readonly (readonly [string, Reader])[] = [
  ['Poysha', money],
  ['At', moment],
  ['Minutes', number(durationText)],
  ['Id', named],
];

/** Every place, by name. */
export function placesText(places: readonly Place[]): string {
  return places.map(placeText).join('; ');
}

const listText = (field: string, value: unknown[]): string =>
  value
    .map((item) => (field === 'storageTypes' ? storageText(item) : generalText(item)))
    .join(', ');

/** What a value says when its field tells nothing about it. */
const generalText = (value: unknown): string => {
  if (typeof value === 'boolean') {
    return value ? ENTRY_COPY.yes : ENTRY_COPY.no;
  }
  if (isRecord(value)) {
    return Object.entries(value)
      .map(([field, inner]) => `${fieldLabel(field)}: ${valueText(field, inner, value, {})}`)
      .join('; ');
  }
  return String(value);
};

/** A recorded value as a reader says it: "৳450", "30 days", "Mirpur Hub". */
export function valueText(field: string, value: unknown, side: Side, names: Names): string {
  if (isBlank(value)) {
    return ENTRY_COPY.empty;
  }
  const reader =
    BY_FIELD[field] ?? BY_ENDING.find(([ending]) => field.endsWith(ending))?.[1] ?? undefined;
  const read = reader?.(value, side, names);
  if (read !== undefined) {
    return read;
  }
  return Array.isArray(value) ? listText(field, value) : generalText(value);
}
