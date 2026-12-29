import { describe, expect, it } from 'vitest';

import { durationText, isDurationUnit, minutesIn, splitMinutes } from '../durations';

describe('lengths of time', () => {
  it.each([
    [0, { amount: 0, unit: 'days' }],
    [30, { amount: 30, unit: 'minutes' }],
    [90, { amount: 90, unit: 'minutes' }],
    [720, { amount: 12, unit: 'hours' }],
    [1500, { amount: 25, unit: 'hours' }],
    [43_200, { amount: 30, unit: 'days' }],
  ])('splits %i minutes into the largest whole unit', (minutes, expected) => {
    expect(splitMinutes(minutes)).toEqual(expected);
  });

  it('keeps to the units it is given', () => {
    expect(splitMinutes(43_200, ['hours'])).toEqual({ amount: 720, unit: 'hours' });
  });

  it.each([
    [0, '0 minutes'],
    [1, '1 minute'],
    [60, '1 hour'],
    [1440, '1 day'],
    [10_080, '7 days'],
  ])('says %i minutes as "%s"', (minutes, text) => {
    expect(durationText(minutes)).toBe(text);
  });

  it('turns an amount back into minutes', () => {
    expect([minutesIn(3, 'days'), minutesIn(3, 'hours'), minutesIn(3, 'minutes')]).toEqual([
      4320, 180, 3,
    ]);
    expect(isDurationUnit('days')).toBe(true);
    expect(isDurationUnit('weeks')).toBe(false);
  });
});
