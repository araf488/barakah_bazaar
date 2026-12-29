// The API's limits on delivery zones and slots (src/modules/delivery/delivery.constants.ts), and
// how places, days and times are written in a form.

/** Longest zone or slot name (`MaxZoneNameLength`). */
export const DELIVERY_NAME_MAX_LENGTH = 80;

/** Highest fee or free-delivery level (`MaxAmountPoysha`): 10 lakh taka. */
export const MAX_DELIVERY_POYSHA = 100_000_000;

/** Places one zone can name (`MaxRulesPerZone`). */
export const MAX_ZONE_PLACES = 500;

/** Orders one slot can take in a day (`MaxSlotCapacity`). */
export const MAX_SLOT_ORDERS = 10_000;

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/** The week as the API numbers it. */
export const WEEK_DAYS = [
  { value: 0, name: 'Sunday', short: 'Sun' },
  { value: 1, name: 'Monday', short: 'Mon' },
  { value: 2, name: 'Tuesday', short: 'Tue' },
  { value: 3, name: 'Wednesday', short: 'Wed' },
  { value: 4, name: 'Thursday', short: 'Thu' },
  { value: 5, name: 'Friday', short: 'Fri' },
  { value: 6, name: 'Saturday', short: 'Sat' },
] as const;

/** A place a zone names: a whole division, a whole district in it, or one thana or upazila. */
export interface Place {
  division: string;
  district: string | null;
  unit: string | null;
}

/** The same text for the same place; also how a form sends one. */
export const placeKey = ({ division, district, unit }: Place): string =>
  JSON.stringify([division, district, unit]);

const isName = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isNameOrNull = (value: unknown): value is string | null => value === null || isName(value);

/** The place a `placeKey` stands for, or null for anything else. */
export const parsePlaceKey = (key: string): Place | null => {
  let parts: unknown;
  try {
    parts = JSON.parse(key);
  } catch {
    return null;
  }
  if (!Array.isArray(parts)) {
    return null;
  }
  const [division, district, unit] = parts as unknown[];
  return isName(division) && isNameOrNull(district) && isNameOrNull(unit)
    ? { division, district, unit }
    : null;
};

/** By name, a whole district before the thanas in it. */
export const comparePlaces = (a: Place, b: Place): number =>
  a.division.localeCompare(b.division) ||
  (a.district ?? '').localeCompare(b.district ?? '') ||
  (a.unit ?? '').localeCompare(b.unit ?? '');

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** 540 for a time field's "09:00", or null when it holds none. */
export const timeToMinute = (value: string): number | null => {
  const [, hours, minutes] = CLOCK.exec(value) ?? [];
  return hours && minutes ? Number(hours) * MINUTES_PER_HOUR + Number(minutes) : null;
};

/** The same for the end of a slot, where midnight is the end of the day and not its start. */
export const endTimeToMinute = (value: string): number | null => {
  const minute = timeToMinute(value);
  return minute === 0 ? MINUTES_PER_DAY : minute;
};

/** "09:00" for a time field; the end of the day is "00:00", which a clock calls midnight. */
export const minuteToTime = (minute: number): string => {
  const ofDay = minute % MINUTES_PER_DAY;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(ofDay / MINUTES_PER_HOUR))}:${pad(ofDay % MINUTES_PER_HOUR)}`;
};
