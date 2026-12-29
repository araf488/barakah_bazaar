import {
  calendarDay,
  dhakaDate,
  dhakaMidnight,
  dhakaMinuteOfDay,
  dhakaToday,
  endOfDhakaDay,
} from './dhaka-clock';

/** The first instant of 28 December in Dhaka: the evening of the 27th in UTC. */
const MIDNIGHT = new Date('2026-12-27T18:00:00.000Z');
const JUST_BEFORE = new Date(MIDNIGHT.getTime() - 1);

describe('dhaka clock', () => {
  describe('dhakaDate', () => {
    it('is the Dhaka calendar date, not the UTC one', () => {
      expect(dhakaDate(MIDNIGHT)).toBe('2026-12-28');
      expect(dhakaDate(JUST_BEFORE)).toBe('2026-12-27');
    });

    it('crosses a year on Dhaka time', () => {
      expect(dhakaDate(new Date('2026-12-31T17:59:59.999Z'))).toBe('2026-12-31');
      expect(dhakaDate(new Date('2026-12-31T18:00:00.000Z'))).toBe('2027-01-01');
    });
  });

  describe('dhakaMinuteOfDay', () => {
    it.each([
      ['2026-12-27T18:00:00.000Z', 0],
      ['2026-12-28T02:00:00.000Z', 480],
      ['2026-12-28T04:30:59.999Z', 630],
      ['2026-12-28T17:59:59.999Z', 1439],
    ])('%s is minute %i', (instant, minute) => {
      expect(dhakaMinuteOfDay(new Date(instant))).toBe(minute);
    });
  });

  describe('dhakaToday', () => {
    it('is the Dhaka date as a DATE column holds it, at midnight UTC', () => {
      expect(dhakaToday(MIDNIGHT).toISOString()).toBe('2026-12-28T00:00:00.000Z');
      expect(dhakaToday(JUST_BEFORE).toISOString()).toBe('2026-12-27T00:00:00.000Z');
    });
  });

  describe('dhakaMidnight', () => {
    it('is the instant a calendar date begins in Dhaka', () => {
      expect(dhakaMidnight(new Date('2026-12-28T00:00:00.000Z'))).toEqual(MIDNIGHT);
    });
  });

  describe('endOfDhakaDay', () => {
    it('is the last millisecond of the same day in Dhaka', () => {
      expect(endOfDhakaDay(MIDNIGHT).toISOString()).toBe('2026-12-28T17:59:59.999Z');
      expect(endOfDhakaDay(JUST_BEFORE)).toEqual(JUST_BEFORE);
    });
  });

  describe('calendarDay', () => {
    it('drops any time of day from what a client sent', () => {
      expect(calendarDay('2026-09-03').toISOString()).toBe('2026-09-03T00:00:00.000Z');
      expect(calendarDay('2026-09-03T21:30:00.000Z').toISOString()).toBe(
        '2026-09-03T00:00:00.000Z',
      );
    });

    it('gives an invalid date rather than throwing on nonsense', () => {
      expect(Number.isNaN(calendarDay('not-a-date').getTime())).toBe(true);
    });
  });
});
