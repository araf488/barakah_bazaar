import {
  DAY_MS,
  asDhakaClock,
  dhakaDate,
  dhakaMidnight,
  dhakaToday,
} from '../../common/time/dhaka-clock';
import { DashboardBucket, DashboardRange, DashboardRangeDays } from './dashboard.constants';

const HOUR_MS = 60 * 60_000;

/** Where `HH` sits in an ISO instant: the two characters after the `T`. */
const ISO_HOUR_START = 11;
const ISO_HOUR_END = 13;

/** A stretch of time to report on, and the one before it to compare with. Ends are exclusive. */
export interface Period {
  readonly range: DashboardRange;
  readonly from: Date;
  readonly to: Date;
  readonly previousFrom: Date;
  readonly previousTo: Date;
  readonly bucket: DashboardBucket;
}

/**
 * From Dhaka midnight of the first day up to now. The previous period is the same stretch moved
 * back by the length of the range, so an unfinished day is compared with an equally unfinished one
 * and a quiet morning does not read as a collapse.
 */
export const resolvePeriod = (range: DashboardRange, now: Date): Period => {
  const lengthMs = DashboardRangeDays[range] * DAY_MS;
  const from = new Date(dhakaMidnight(dhakaToday(now)).getTime() + DAY_MS - lengthMs);

  return {
    range,
    from,
    to: now,
    previousFrom: new Date(from.getTime() - lengthMs),
    previousTo: new Date(now.getTime() - lengthMs),
    bucket: range === 'today' ? 'hour' : 'day',
  };
};

/**
 * Every bucket of the period that has begun, in order, keyed exactly as `dhakaBucket` in
 * `dashboard.sql.ts` keys them. A query returns no row for a bucket with nothing in it, so the
 * chart's axis comes from here.
 */
export const bucketKeys = (period: Period): string[] => {
  const hourly = period.bucket === 'hour';
  const stepMs = hourly ? HOUR_MS : DAY_MS;
  const count = Math.floor((period.to.getTime() - period.from.getTime()) / stepMs) + 1;

  return Array.from({ length: count }, (_, index) => {
    const start = new Date(period.from.getTime() + index * stepMs);
    return hourly
      ? asDhakaClock(start).toISOString().slice(ISO_HOUR_START, ISO_HOUR_END)
      : dhakaDate(start);
  });
};

/** Change in percent to one decimal, or null when there is nothing to compare with. */
export const changePercent = (current: number, previous: number): number | null =>
  previous === 0 ? null : Math.round(((current - previous) / previous) * 1000) / 10;
