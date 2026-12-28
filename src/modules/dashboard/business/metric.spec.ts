import { percentOf, roundToTenth, toMetric } from './metric';

describe('toMetric', () => {
  it('carries both numbers and the change between them', () => {
    expect(toMetric(318, 294)).toEqual({ current: 318, previous: 294, changePercent: 8.2 });
  });

  it('has no change to report from nothing', () => {
    expect(toMetric(5, 0)).toEqual({ current: 5, previous: 0, changePercent: null });
    expect(toMetric(0, 0)).toEqual({ current: 0, previous: 0, changePercent: null });
  });
});

describe('percentOf', () => {
  it.each([
    [1, 3, 33.3],
    [2, 2, 100],
    [0, 7, 0],
    [0, 0, 0],
  ])('%i of %i is %d', (part, whole, percent) => {
    expect(percentOf(part, whole)).toBe(percent);
  });
});

describe('roundToTenth', () => {
  it.each([
    [4.26, 4.3],
    [2.6667, 2.7],
    [5, 5],
  ])('%d is %d', (value, rounded) => {
    expect(roundToTenth(value)).toBe(rounded);
  });
});
