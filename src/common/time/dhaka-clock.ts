/**
 * The shop's clock. Every "today", cutoff and weekday is Asia/Dhaka, whatever zone the server
 * runs in: the containers are on UTC, where reading the local clock is six hours behind the shop.
 *
 * Two kinds of `Date` appear here, and mixing them up is the usual mistake:
 * - an **instant**, a moment in time, like `now` or `orders.placed_at`;
 * - a **calendar day**, a date with no time, held as midnight UTC because that is how Prisma reads
 *   and writes a `DATE` column such as `orders.delivery_date`.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export const DAY_MS = 24 * HOUR_MS;

/**
 * Dhaka is a fixed +06:00: Bangladesh has no daylight saving. That is what lets this be plain
 * arithmetic and still agree with Postgres, which is given the zone by name.
 */
const DHAKA_OFFSET_MS = 6 * HOUR_MS;

/** `YYYY-MM-DD` is the first ten characters of an ISO instant. */
const ISO_DATE_LENGTH = 10;

/** The instant moved so that its UTC fields read as the Dhaka clock. Never store or compare it. */
export const asDhakaClock = (instant: Date): Date => new Date(instant.getTime() + DHAKA_OFFSET_MS);

/** The Dhaka calendar date of an instant, `YYYY-MM-DD`. */
export const dhakaDate = (instant: Date): string =>
  asDhakaClock(instant).toISOString().slice(0, ISO_DATE_LENGTH);

/** Minutes since Dhaka midnight, comparable with a delivery slot's `startMinute`. */
export const dhakaMinuteOfDay = (instant: Date): number => {
  const clock = asDhakaClock(instant);
  return clock.getUTCHours() * 60 + clock.getUTCMinutes();
};

/** Drops the time of day from a date a client sent. An unreadable one stays an invalid date. */
export const calendarDay = (value: string): Date => {
  const time = new Date(value).getTime();
  return new Date(Math.floor(time / DAY_MS) * DAY_MS);
};

/** The calendar day it is in Dhaka at this instant. */
export const dhakaToday = (now: Date): Date => calendarDay(dhakaDate(now));

/** The instant a calendar day begins in Dhaka. */
export const dhakaMidnight = (day: Date): Date => new Date(day.getTime() - DHAKA_OFFSET_MS);

/** The last instant of the Dhaka day that `instant` falls in. */
export const endOfDhakaDay = (instant: Date): Date =>
  new Date(dhakaMidnight(dhakaToday(instant)).getTime() + DAY_MS - 1);
