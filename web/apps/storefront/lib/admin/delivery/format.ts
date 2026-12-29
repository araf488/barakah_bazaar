import { formatPoysha } from '@barakah/ui';

import { formatDuration, formatWindow } from '../dashboard/format';
import { fill } from '../plural';
import type { DeliverySlot, DeliveryZone } from './api';
import { comparePlaces, type Place, WEEK_DAYS } from './rules';
import { SLOTS_COPY } from './slotCopy';
import { PLACES_COPY, ZONES_COPY } from './zoneCopy';

const LOCALE = 'en';

/** Places named in a list row before the rest are counted. */
const PLACES_SHOWN = 3;

/** "Gulshan, Dhaka", "All of Gazipur district" or "All of Sylhet division". */
export const placeText = ({ division, district, unit }: Place): string => {
  if (!district) {
    return fill(PLACES_COPY.wholeDivision, { name: division });
  }
  return unit
    ? fill(PLACES_COPY.unit, { unit, district })
    : fill(PLACES_COPY.wholeDistrict, { name: district });
};

/** What delivery costs in a zone, and from what basket it is free. */
export const feeText = ({
  feePoysha,
  freeAbovePoysha,
}: Pick<DeliveryZone, 'feePoysha' | 'freeAbovePoysha'>): string[] => {
  if (feePoysha === 0) {
    return [ZONES_COPY.free];
  }
  return [
    fill(ZONES_COPY.fee, { fee: formatPoysha(feePoysha, LOCALE) }),
    freeAbovePoysha === null
      ? ZONES_COPY.neverFree
      : fill(ZONES_COPY.freeFrom, { amount: formatPoysha(freeAbovePoysha, LOCALE) }),
  ];
};

/** The first few places a zone names, by name, and how many more there are. */
export const placesText = (rules: readonly Place[]): string => {
  const names = [...rules].sort(comparePlaces).map(placeText);
  const shown = names.slice(0, PLACES_SHOWN).join('; ');
  return names.length > PLACES_SHOWN
    ? fill(ZONES_COPY.andMore, { places: shown, count: names.length - PLACES_SHOWN })
    : shown;
};

export const daysText = (days: readonly number[]): string =>
  days.length === WEEK_DAYS.length
    ? SLOTS_COPY.everyDay
    : WEEK_DAYS.filter((day) => days.includes(day.value))
        .map((day) => day.short)
        .join(', ');

export const slotTime = ({
  startMinute,
  endMinute,
}: Pick<DeliverySlot, 'startMinute' | 'endMinute'>): string => formatWindow(startMinute, endMinute);

export const closesText = (cutoffMinutes: number): string =>
  cutoffMinutes === 0
    ? SLOTS_COPY.closesAtStart
    : fill(SLOTS_COPY.closes, { time: formatDuration(cutoffMinutes) });
