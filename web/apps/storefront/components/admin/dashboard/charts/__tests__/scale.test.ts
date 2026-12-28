import { describe, expect, it } from 'vitest';

import { areaPath, centreOf, heightOf, labelledSteps, linePath, niceTicks } from '../scale';

describe('niceTicks', () => {
  it.each([
    [0, 1, [0]],
    [1, 1, [0, 1]],
    [3, 1, [0, 1, 2, 3]],
    [7, 1, [0, 2, 4, 6, 8]],
    [42, 1, [0, 20, 40, 60]],
    [100, 1, [0, 50, 100]],
    [30, 100, [0, 100]],
    [1_234_500, 100, [0, 500_000, 1_000_000, 1_500_000]],
  ])('marks up to %i in steps of at least %i as %j', (max, unit, ticks) => {
    expect(niceTicks(max, unit)).toEqual(ticks);
  });

  it('always reaches the largest value', () => {
    for (let max = 1; max < 3000; max += 7) {
      expect(niceTicks(max, 1).at(-1)).toBeGreaterThanOrEqual(max);
      expect(niceTicks(max, 1).length).toBeLessThanOrEqual(5);
    }
  });
});

describe('heightOf', () => {
  it('is a share of the axis, kept inside the plot', () => {
    expect(heightOf(5, 20)).toBe(25);
    expect(heightOf(30, 20)).toBe(100);
    expect(heightOf(-3, 20)).toBe(0);
  });

  it('is zero, not NaN, when the axis has no height', () => {
    expect(heightOf(0, 0)).toBe(0);
  });
});

describe('the paths', () => {
  it('joins the middle of each step, highest at the top', () => {
    expect(linePath([0, 10, 5, 10], 10)).toBe('M12.5 100 L37.5 0 L62.5 50 L87.5 0');
    expect(areaPath([0, 10], 10)).toBe('M25 100 L75 0 L75 100 L25 100 Z');
  });

  it('runs flat along the baseline when everything is zero', () => {
    expect(linePath([0, 0], 0)).toBe('M25 100 L75 100');
  });

  it('has no area under one point, and nothing at all without points', () => {
    expect(linePath([4], 4)).toBe('M50 0');
    expect(areaPath([4], 4)).toBe('');
    expect(linePath([], 0)).toBe('');
    expect(areaPath([], 0)).toBe('');
  });
});

describe('labelledSteps', () => {
  it.each([
    [0, []],
    [1, [0]],
    [7, [0, 2, 4, 6]],
    [30, [0, 5, 10, 15, 20, 25]],
    [90, [0, 15, 30, 45, 60, 75]],
  ])('labels %i steps at %j', (count, steps) => {
    expect(labelledSteps(count, 6)).toEqual(steps);
  });

  it('centres a label on its step', () => {
    expect(centreOf(0, 1)).toBe(50);
    expect(centreOf(6, 7)).toBe(92.86);
  });
});
