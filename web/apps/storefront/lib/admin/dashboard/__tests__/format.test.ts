import { describe, expect, it } from 'vitest';

import {
  formatAge,
  formatCompactCount,
  formatCompactTaka,
  formatDay,
  formatDuration,
  formatMinutes,
  formatPercent,
  formatTaka,
  formatTime,
  formatToday,
  formatTrendKey,
  formatWindow,
  formatWhen,
} from '../format';

const NOW = new Date('2026-12-28T04:42:00.000Z');

describe('formatMinutes', () => {
  it.each([
    [1, '1 min'],
    [59, '59 min'],
    [60, '1 h'],
    [179, '2 h'],
    [1439, '23 h'],
    [1440, '1 d'],
    [4000, '2 d'],
  ])('reads %i as %s', (minutes, text) => {
    expect(formatMinutes(minutes)).toBe(text);
  });
});

describe('formatAge', () => {
  it('counts back from now', () => {
    expect(formatAge('2026-12-28T04:00:00.000Z', NOW)).toBe('42 min ago');
    expect(formatAge('2026-12-26T04:00:00.000Z', NOW)).toBe('2 d ago');
  });

  it('says just now within a minute, and for a time still ahead', () => {
    expect(formatAge('2026-12-28T04:41:30.000Z', NOW)).toBe('just now');
    expect(formatAge('2026-12-28T04:45:00.000Z', NOW)).toBe('just now');
  });
});

describe('formatWindow', () => {
  it.each([
    [600, 720, '10 am to 12 pm'],
    [870, 1080, '2:30 pm to 6 pm'],
    [0, 545, '12 am to 9:05 am'],
    [1320, 1440, '10 pm to 12 am'],
  ])('reads %i to %i as %s', (start, end, text) => {
    expect(formatWindow(start, end)).toBe(text);
  });
});

describe('Dhaka dates', () => {
  it('turns the day at Dhaka midnight, not at UTC midnight', () => {
    expect(formatToday(new Date('2026-12-27T17:59:00.000Z'))).toBe('Sun 27 Dec');
    expect(formatToday(new Date('2026-12-27T18:00:00.000Z'))).toBe('Mon 28 Dec');
    expect(formatDay('2026-12-29T18:00:00.000Z')).toBe('30 Dec');
  });

  it('reads the time on a Dhaka clock', () => {
    expect(formatTime(NOW)).toBe('10:42 am');
  });
});

describe('formatTrendKey', () => {
  it.each([
    ['day', '2026-12-28', '28 Dec'],
    ['day', '2027-01-01', '1 Jan'],
    ['hour', '00', '12 am'],
    ['hour', '09', '9 am'],
    ['hour', '18', '6 pm'],
  ] as const)('reads the %s %s as %s', (bucket, key, text) => {
    expect(formatTrendKey(bucket, key)).toBe(text);
  });
});

describe('money and counts', () => {
  it('rounds to whole taka', () => {
    expect(formatTaka(1_230_049)).toBe('৳12,300');
    expect(formatTaka(1_230_050)).toBe('৳12,301');
    expect(formatTaka(0)).toBe('৳0');
    expect(formatTaka(-120_000)).toBe('-৳1,200');
    expect(formatTaka(-40)).toBe('৳0');
  });

  it('shortens for an axis', () => {
    expect(formatCompactTaka(42_000_000)).toBe('৳420K');
    expect(formatCompactTaka(125_000_000)).toBe('৳1.3M');
    expect(formatCompactTaka(50_000)).toBe('৳500');
    expect(formatCompactCount(1200)).toBe('1.2K');
  });

  it('writes a percent with a decimal only when it has one', () => {
    expect(formatPercent(40)).toBe('40%');
    expect(formatPercent(12.54)).toBe('12.5%');
    expect(formatPercent(1200)).toBe('1,200%');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [59, '59 min'],
    [60, '1 h'],
    [95, '1 h 35 min'],
    [1439, '23 h 59 min'],
    [1440, '1 d'],
    [1499, '1 d'],
    [3065, '2 d 3 h'],
  ])('reads %i minutes as %s', (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });
});

describe('formatWhen', () => {
  const at = new Date('2026-12-28T04:42:00.000Z');
  it.each([
    ['2026-12-28T01:40:00.000Z', '3 h ago'],
    ['2026-12-27T04:42:01.000Z', '23 h ago'],
    ['2026-12-27T04:42:00.000Z', '27 Dec, 10:42 am'],
  ])('reads %s as %s', (iso, text) => {
    expect(formatWhen(iso, at)).toBe(text);
  });
});
