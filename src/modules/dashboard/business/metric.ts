import { changePercent, Period } from '../period';
import { MetricDto, PeriodDto } from './business.dto';

export const toMetric = (current: number, previous: number): MetricDto => ({
  current,
  previous,
  changePercent: changePercent(current, previous),
});

export const roundToTenth = (value: number): number => Math.round(value * 10) / 10;

/** A share in percent to one decimal. Zero, not NaN, of nothing. */
export const percentOf = (part: number, whole: number): number =>
  whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10;

export const toPeriodDto = (period: Period): PeriodDto => ({
  range: period.range,
  bucket: period.bucket,
  from: period.from.toISOString(),
  to: period.to.toISOString(),
  previousFrom: period.previousFrom.toISOString(),
  previousTo: period.previousTo.toISOString(),
});
