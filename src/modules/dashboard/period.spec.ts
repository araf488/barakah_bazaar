import { bucketKeys, changePercent, resolvePeriod } from './period';

/** 08:00 on 28 December 2026 in Dhaka, which is still 02:00 UTC. */
const MORNING = new Date('2026-12-28T02:00:00.000Z');
/** The first instant of 28 December in Dhaka: the evening of the 27th in UTC. */
const MIDNIGHT = new Date('2026-12-27T18:00:00.000Z');

const iso = (date: Date): string => date.toISOString();

describe('dashboard period', () => {
  describe('resolvePeriod', () => {
    it('compares today so far with yesterday up to the same time', () => {
      const period = resolvePeriod('today', MORNING);

      expect(period.range).toBe('today');
      expect(period.bucket).toBe('hour');
      expect(iso(period.from)).toBe('2026-12-27T18:00:00.000Z');
      expect(iso(period.to)).toBe('2026-12-28T02:00:00.000Z');
      expect(iso(period.previousFrom)).toBe('2026-12-26T18:00:00.000Z');
      expect(iso(period.previousTo)).toBe('2026-12-27T02:00:00.000Z');
    });

    it.each([
      ['7d', '2026-12-21T18:00:00.000Z', '2026-12-14T18:00:00.000Z', '2026-12-21T02:00:00.000Z'],
      ['30d', '2026-11-28T18:00:00.000Z', '2026-10-29T18:00:00.000Z', '2026-11-28T02:00:00.000Z'],
      ['90d', '2026-09-29T18:00:00.000Z', '2026-07-01T18:00:00.000Z', '2026-09-29T02:00:00.000Z'],
    ] as const)(
      '%s starts at Dhaka midnight and is preceded by the same length',
      (range, from, previousFrom, previousTo) => {
        const period = resolvePeriod(range, MORNING);

        expect(period.bucket).toBe('day');
        expect(iso(period.from)).toBe(from);
        expect(iso(period.to)).toBe('2026-12-28T02:00:00.000Z');
        expect(iso(period.previousFrom)).toBe(previousFrom);
        expect(iso(period.previousTo)).toBe(previousTo);
      },
    );
  });

  describe('bucketKeys', () => {
    it('lists every Dhaka day of the range, ending today', () => {
      expect(bucketKeys(resolvePeriod('7d', MORNING))).toEqual([
        '2026-12-22',
        '2026-12-23',
        '2026-12-24',
        '2026-12-25',
        '2026-12-26',
        '2026-12-27',
        '2026-12-28',
      ]);
    });

    it.each([
      ['30d', 30],
      ['90d', 90],
    ] as const)('gives %s one key per day', (range, count) => {
      const keys = bucketKeys(resolvePeriod(range, MORNING));

      expect(new Set(keys).size).toBe(count);
      expect(keys).toHaveLength(count);
    });

    it('lists the hours of today that have begun', () => {
      expect(bucketKeys(resolvePeriod('today', MORNING))).toEqual([
        '00',
        '01',
        '02',
        '03',
        '04',
        '05',
        '06',
        '07',
        '08',
      ]);
    });

    it('has a bucket for the very first instant of the day', () => {
      expect(bucketKeys(resolvePeriod('today', MIDNIGHT))).toEqual(['00']);
      expect(bucketKeys(resolvePeriod('7d', MIDNIGHT))).toHaveLength(7);
    });

    it('has all 24 hours at the last instant of the day', () => {
      const keys = bucketKeys(resolvePeriod('today', new Date('2026-12-28T17:59:59.999Z')));

      expect(keys).toHaveLength(24);
      expect(keys[23]).toBe('23');
    });
  });

  describe('changePercent', () => {
    it.each([
      [12, 10, 20],
      [5, 10, -50],
      [10, 10, 0],
      [0, 5, -100],
      [10, 3, 233.3],
    ])('from %i against %i is %d', (current, previous, change) => {
      expect(changePercent(current, previous)).toBe(change);
    });

    it('has no answer when there is nothing to compare with', () => {
      expect(changePercent(5, 0)).toBeNull();
      expect(changePercent(0, 0)).toBeNull();
    });
  });
});
