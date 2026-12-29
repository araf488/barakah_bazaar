import { takaToPoysha } from '../orders/rules';
import { fill } from '../plural';
import { type Parsed, refuse, text, WHOLE } from '../stock/forms';
import type { SlotInput, SlotPromise, SlotTerms, ZoneInput } from './api';
import {
  DELIVERY_NAME_MAX_LENGTH,
  endTimeToMinute,
  MAX_DELIVERY_POYSHA,
  MAX_SLOT_ORDERS,
  parsePlaceKey,
  type Place,
  timeToMinute,
  WEEK_DAYS,
} from './rules';
import { SLOT_FORM_ERRORS } from './slotCopy';
import { ZONE_FORM_ERRORS } from './zoneCopy';

// Reading the delivery forms, making the API's checks first where the form can.

/** Each check with what it says when it fails, in the order the fields appear. */
type Checks<T> = readonly (readonly [(fields: T) => boolean, string])[];

const firstFailed = <T>(checks: Checks<T>, fields: T): string | null =>
  checks.find(([isFine]) => !isFine(fields))?.[1] ?? null;

const isName = (value: string): boolean => value !== '' && value.length <= DELIVERY_NAME_MAX_LENGTH;
const isOptionalName = (value: string): boolean => value.length <= DELIVERY_NAME_MAX_LENGTH;

/** A form's fields together with the id of what it changes. */
const withId = <T>(form: FormData, invalid: string, parsed: Parsed<T>): Parsed<[string, T]> => {
  const id = text(form, 'id');
  if (!parsed.ok) {
    return parsed;
  }
  return id ? { ok: true, input: [id, parsed.input] } : refuse(invalid);
};

/** Which zone or slot to switch, and which way. */
export const parseSwitchForm = (form: FormData): Parsed<[string, { isActive: boolean }]> => {
  const on = text(form, 'on');
  return withId(
    form,
    ZONE_FORM_ERRORS.invalid,
    ['true', 'false'].includes(on)
      ? { ok: true, input: { isActive: on === 'true' } }
      : refuse(ZONE_FORM_ERRORS.invalid),
  );
};

export const parseMakeDefaultForm = (form: FormData): Parsed<[string, { isDefault: true }]> =>
  withId(form, ZONE_FORM_ERRORS.invalid, { ok: true, input: { isDefault: true } });

// ── Zones ─────────────────────────────────────────────────────────────────────

const readZone = (form: FormData) => {
  const freeFrom = text(form, 'freeFrom');
  return {
    nameEn: text(form, 'nameEn'),
    nameBn: text(form, 'nameBn'),
    feePoysha: takaToPoysha(text(form, 'fee')),
    /** Null when it was left empty. */
    freeFrom: freeFrom ? { poysha: takaToPoysha(freeFrom) } : null,
    places: form.getAll('place').map((key) => parsePlaceKey(String(key))),
  };
};
type ZoneFields = ReturnType<typeof readZone>;

const isAmount = (poysha: number | null, min: number): poysha is number =>
  poysha !== null && poysha >= min && poysha <= MAX_DELIVERY_POYSHA;

const ZONE_CHECKS: Checks<ZoneFields> = [
  [({ nameEn }) => isName(nameEn), ZONE_FORM_ERRORS.name],
  [({ nameBn }) => isOptionalName(nameBn), ZONE_FORM_ERRORS.nameBnTooLong],
  [({ feePoysha }) => isAmount(feePoysha, 0), ZONE_FORM_ERRORS.fee],
  [({ freeFrom }) => !freeFrom || isAmount(freeFrom.poysha, 1), ZONE_FORM_ERRORS.freeFrom],
  [({ places }) => !places.includes(null), ZONE_FORM_ERRORS.invalid],
];

/** A zone's name, fee and places. What was left empty goes as null, which clears it on an edit. */
export const parseZoneForm = (form: FormData): Parsed<ZoneInput> => {
  const zone = readZone(form);
  const failed = firstFailed(ZONE_CHECKS, zone);
  if (failed) {
    return refuse(failed);
  }
  const notAdded = text(form, 'notAdded');
  if (notAdded) {
    return refuse(fill(ZONE_FORM_ERRORS.placeNotAdded, { place: notAdded }));
  }
  return {
    ok: true,
    input: {
      nameEn: zone.nameEn,
      nameBn: zone.nameBn || null,
      feePoysha: zone.feePoysha ?? 0,
      freeAbovePoysha: zone.freeFrom?.poysha ?? null,
      rules: zone.places.filter((place): place is Place => place !== null),
    },
  };
};

export const parseZoneEditForm = (form: FormData): Parsed<[string, ZoneInput]> =>
  withId(form, ZONE_FORM_ERRORS.invalid, parseZoneForm(form));

// ── Slots ─────────────────────────────────────────────────────────────────────

const readTerms = (form: FormData) => ({
  labelEn: text(form, 'nameEn'),
  labelBn: text(form, 'nameBn'),
  capacity: text(form, 'capacity'),
  cutoff: text(form, 'cutoff'),
});
type TermFields = ReturnType<typeof readTerms>;

const NAME_CHECKS: Checks<TermFields> = [
  [({ labelEn }) => isName(labelEn), SLOT_FORM_ERRORS.name],
  [({ labelBn }) => isOptionalName(labelBn), SLOT_FORM_ERRORS.nameBnTooLong],
];

const ORDER_CHECKS: Checks<TermFields> = [
  [
    ({ capacity }) =>
      WHOLE.test(capacity) && Number(capacity) >= 1 && Number(capacity) <= MAX_SLOT_ORDERS,
    SLOT_FORM_ERRORS.capacity,
  ],
  [({ cutoff }) => WHOLE.test(cutoff), SLOT_FORM_ERRORS.cutoff],
];

const readPromise = (form: FormData) => {
  const days = form.getAll('day');
  return {
    warehouseId: text(form, 'hub'),
    startMinute: timeToMinute(text(form, 'start')),
    endMinute: endTimeToMinute(text(form, 'end')),
    daysOfWeek: WEEK_DAYS.map((day) => day.value).filter((day) => days.includes(String(day))),
  };
};
type PromiseFields = ReturnType<typeof readPromise>;

const endsAfterStart = ({ startMinute, endMinute }: PromiseFields): boolean =>
  startMinute !== null && endMinute !== null && endMinute > startMinute;

const PROMISE_CHECKS: Checks<PromiseFields> = [
  [({ warehouseId }) => warehouseId !== '', SLOT_FORM_ERRORS.hub],
  [
    ({ startMinute, endMinute }) => startMinute !== null && endMinute !== null,
    SLOT_FORM_ERRORS.times,
  ],
  [endsAfterStart, SLOT_FORM_ERRORS.endBeforeStart],
  [({ daysOfWeek }) => daysOfWeek.length > 0, SLOT_FORM_ERRORS.days],
];

const toTerms = ({ labelEn, labelBn, capacity, cutoff }: TermFields): SlotTerms => ({
  labelEn,
  labelBn: labelBn || null,
  capacity: Number(capacity),
  cutoffMinutes: Number(cutoff),
});

const toPromise = (fields: PromiseFields): SlotPromise => ({
  warehouseId: fields.warehouseId,
  startMinute: fields.startMinute ?? 0,
  endMinute: fields.endMinute ?? 0,
  daysOfWeek: fields.daysOfWeek,
});

const hasCold = (form: FormData): boolean => form.get('cold') !== null;

/** Every field of a slot. */
export const parseSlotForm = (form: FormData): Parsed<SlotInput> => {
  const terms = readTerms(form);
  const promise = readPromise(form);
  const failed =
    firstFailed(NAME_CHECKS, terms) ??
    firstFailed(PROMISE_CHECKS, promise) ??
    firstFailed(ORDER_CHECKS, terms);
  if (failed) {
    return refuse(failed);
  }
  const input = { ...toPromise(promise), ...toTerms(terms), supportsPerishable: hasCold(form) };
  return input.cutoffMinutes > input.startMinute
    ? refuse(SLOT_FORM_ERRORS.cutoffTooEarly)
    : { ok: true, input };
};

/**
 * The fields of a slot with open orders. What those were promised is not on the form, so it is not
 * sent; cold transport may still be added.
 */
const parsePromisedSlotForm = (form: FormData): Parsed<Partial<SlotInput>> => {
  const terms = readTerms(form);
  const failed = firstFailed(NAME_CHECKS, terms) ?? firstFailed(ORDER_CHECKS, terms);
  return failed
    ? refuse(failed)
    : {
        ok: true,
        input: { ...toTerms(terms), ...(hasCold(form) ? { supportsPerishable: true } : {}) },
      };
};

export const parseSlotEditForm = (form: FormData): Parsed<[string, Partial<SlotInput>]> =>
  withId(
    form,
    SLOT_FORM_ERRORS.invalid,
    text(form, 'promised') ? parsePromisedSlotForm(form) : parseSlotForm(form),
  );
