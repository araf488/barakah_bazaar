import { formatCount, POYSHA_PER_TAKA, TAKA_SIGN } from '@barakah/ui';

import { dateLocaleOf, DHAKA_TIME_ZONE } from '../../dates';
import type { TrendBucket } from './api';

const LOCALE = dateLocaleOf('en');
const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const NOON_HOUR = 12;

/** "45 min", "3 h", "2 d": the largest whole unit, rounded down. */
export const formatMinutes = (minutes: number): string => {
  if (minutes < MINUTES_PER_HOUR) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  return hours < HOURS_PER_DAY ? `${hours} h` : `${Math.floor(hours / HOURS_PER_DAY)} d`;
};

/** "45 min", "1 h 35 min", "2 d 3 h": two units, for a wait whose size is the point. */
export const formatDuration = (minutes: number): string => {
  const minutesPerDay = MINUTES_PER_HOUR * HOURS_PER_DAY;
  if (minutes < MINUTES_PER_HOUR) {
    return formatMinutes(minutes);
  }
  const rest =
    minutes < minutesPerDay
      ? minutes % MINUTES_PER_HOUR
      : Math.floor((minutes % minutesPerDay) / MINUTES_PER_HOUR) * MINUTES_PER_HOUR;
  return rest === 0 ? formatMinutes(minutes) : `${formatMinutes(minutes)} ${formatMinutes(rest)}`;
};

/** "42 min ago"; "just now" within the first minute, or when the two clocks disagree. */
export const formatAge = (iso: string, now: Date): string => {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / MINUTE_MS);
  return minutes < 1 ? 'just now' : `${formatMinutes(minutes)} ago`;
};

/** A minute of the day as a clock reads it: 600 is "10 am", 870 is "2:30 pm". */
export const clockTime = (minuteOfDay: number): string => {
  const hour = Math.floor(minuteOfDay / MINUTES_PER_HOUR) % HOURS_PER_DAY;
  const minute = minuteOfDay % MINUTES_PER_HOUR;
  const suffix = hour < NOON_HOUR ? 'am' : 'pm';
  const shown = hour % NOON_HOUR || NOON_HOUR;
  return minute === 0
    ? `${shown} ${suffix}`
    : `${shown}:${String(minute).padStart(2, '0')} ${suffix}`;
};

/** "10 am to 12 pm". */
export const formatWindow = (startMinute: number, endMinute: number): string =>
  `${clockTime(startMinute)} to ${clockTime(endMinute)}`;

/** "Mon 28 Dec" in Dhaka. */
export const formatToday = (now: Date): string =>
  new Intl.DateTimeFormat(LOCALE, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: DHAKA_TIME_ZONE,
  })
    .format(now)
    .replace(',', '');

/** "10:42 am" in Dhaka. */
export const formatTime = (now: Date): string =>
  new Intl.DateTimeFormat(LOCALE, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: DHAKA_TIME_ZONE,
  }).format(now);

/** "30 Dec" in Dhaka. */
export const formatDay = (iso: string): string =>
  new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
    timeZone: DHAKA_TIME_ZONE,
  }).format(new Date(iso));

/** "3 h ago" within a day, then "26 Dec, 10:42 am": an old entry is looked up by its date. */
export const formatWhen = (iso: string, now: Date): string => {
  const at = new Date(iso);
  const isRecent = now.getTime() - at.getTime() < HOURS_PER_DAY * MINUTES_PER_HOUR * MINUTE_MS;
  return isRecent ? formatAge(iso, now) : `${formatDay(iso)}, ${formatTime(at)}`;
};

/** An hour of the day, 0 to 23: 18 is "6 pm". 24 reads as midnight again. */
export const formatHour = (hour: number): string => clockTime(hour * MINUTES_PER_HOUR);

/** A trend step's key as a reader says it: "28 Dec", or "6 pm" when the steps are hours. */
export const formatTrendKey = (bucket: TrendBucket, key: string): string =>
  bucket === 'hour' ? formatHour(Number(key)) : formatDay(`${key}T00:00:00+06:00`);

/** Whole taka, "৳12,300" or "-৳300": the poysha are noise at the size of a day's sales. */
export const formatTaka = (poysha: number): string => {
  const taka = Math.round(Math.abs(poysha) / POYSHA_PER_TAKA);
  return `${poysha < 0 && taka > 0 ? '-' : ''}${TAKA_SIGN}${formatCount(taka)}`;
};

const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** "৳420K", for an axis with no room for more. */
export const formatCompactTaka = (poysha: number): string =>
  `${TAKA_SIGN}${COMPACT.format(poysha / POYSHA_PER_TAKA)}`;

/** "1.2K", for an axis with no room for more. */
export const formatCompactCount = (count: number): string => COMPACT.format(count);

/** Up to one decimal: "12.5%", "40%", "1,200%". */
export const formatPercent = (percent: number): string =>
  `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(percent)}%`;
