/** Where a chart's marks and labels go. Positions are percentages of the plot. */

const TARGET_TICKS = 4;
/** A tick step is one of these times a power of ten, so the axis reads in round numbers. */
const NICE_STEPS = [1, 2, 5, 10] as const;
const LARGEST_NICE_STEP = 10;
const FULL = 100;

const round = (value: number): number => Math.round(value * 100) / 100;

const niceStep = (rough: number): number => {
  const power = 10 ** Math.floor(Math.log10(rough));
  return (NICE_STEPS.find((step) => step * power >= rough) ?? LARGEST_NICE_STEP) * power;
};

/**
 * Round-numbered ticks from zero to at least `max`. No step is finer than `unit`: 1 for a count,
 * which has no halves, and 100 for poysha, so money is marked in whole taka. A chart of nothing
 * has the one tick, zero.
 */
export const niceTicks = (max: number, unit: number): number[] => {
  if (max <= 0) {
    return [0];
  }
  const step = Math.max(1, niceStep(max / unit / TARGET_TICKS)) * unit;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step);
};

/** How far up the plot a value sits. Zero when the axis has no height. */
export const heightOf = (value: number, top: number): number =>
  top <= 0 ? 0 : round(Math.min(Math.max(value / top, 0), 1) * FULL);

/** The middle of a step's band, so the first and last points stand clear of the edges. */
export const centreOf = (index: number, count: number): number =>
  round(((index + 0.5) / count) * FULL);

/** The line through every value, in a 100 by 100 box whose y runs down. */
export const linePath = (values: readonly number[], top: number): string =>
  values
    .map((value, index) => {
      const x = centreOf(index, values.length);
      return `${index === 0 ? 'M' : 'L'}${x} ${round(FULL - heightOf(value, top))}`;
    })
    .join(' ');

/** The same line closed down to the baseline. Empty when there is no line to close. */
export const areaPath = (values: readonly number[], top: number): string =>
  values.length < 2
    ? ''
    : `${linePath(values, top)} L${centreOf(values.length - 1, values.length)} ${FULL} L${centreOf(0, values.length)} ${FULL} Z`;

/** Which steps to label: evenly spaced from the first, and never more than `most`. */
export const labelledSteps = (count: number, most: number): number[] => {
  const every = Math.max(1, Math.ceil(count / most));
  return Array.from({ length: Math.ceil(count / every) }, (_, index) => index * every);
};
