import {
  availableOccurrences,
  cutoffAt,
  occurrenceKey,
  SlotTemplate,
  toDateKey,
} from './slot-availability';

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const slot = (overrides: Partial<SlotTemplate> = {}): SlotTemplate => ({
  id: 'slot-1',
  startMinute: 9 * 60,
  endMinute: 11 * 60,
  daysOfWeek: EVERY_DAY,
  capacity: 20,
  cutoffMinutes: 60,
  supportsPerishable: false,
  ...overrides,
});

/** A moment on the Dhaka clock, whatever zone the machine running this is in. */
const dhaka = (clock: string): Date => new Date(`${clock}:00.000+06:00`);

/** A delivery date, as the DATE column holds it. */
const day = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

const tuesday7am = dhaka('2026-09-01T07:00');

describe('occurrenceKey', () => {
  it('is the slot id and the delivery date, so capacity splits per day', () => {
    expect(occurrenceKey('slot-1', day('2026-09-01'))).toBe('slot-1|2026-09-01');
  });

  it('gives two days of the same window different keys', () => {
    expect(occurrenceKey('slot-1', day('2026-09-01'))).not.toBe(
      occurrenceKey('slot-1', day('2026-09-02')),
    );
  });
});

describe('toDateKey', () => {
  it('pads single-digit months and days', () => {
    expect(toDateKey(day('2026-01-05'))).toBe('2026-01-05');
  });

  it('does not throw on an invalid date, so a bad request is refused rather than a fault', () => {
    expect(() => toDateKey(new Date('nonsense'))).not.toThrow();
  });
});

describe('cutoffAt', () => {
  it('closes the stated number of minutes before the window opens, in Dhaka', () => {
    const cutoff = cutoffAt(day('2026-09-01'), slot({ cutoffMinutes: 60 }));

    expect(cutoff.toISOString()).toBe('2026-09-01T02:00:00.000Z');
  });

  it('closes exactly at the window when there is no cutoff', () => {
    const cutoff = cutoffAt(day('2026-09-01'), slot({ cutoffMinutes: 0 }));

    expect(cutoff.toISOString()).toBe('2026-09-01T03:00:00.000Z');
  });
});

describe('availableOccurrences', () => {
  const none = new Map<string, number>();

  it('offers today when the cutoff has not passed', () => {
    const result = availableOccurrences([slot()], none, tuesday7am, 1, false);

    expect(result).toHaveLength(1);
    expect(toDateKey(result[0].date)).toBe('2026-09-01');
  });

  it('drops today once the cutoff has passed', () => {
    // 08:30 is past the 08:00 cutoff for a 09:00 window.
    const late = dhaka('2026-09-01T08:30');

    expect(availableOccurrences([slot()], none, late, 1, false)).toHaveLength(0);
  });

  it('treats a cutoff that has just landed as closed, not closing', () => {
    const exactly = dhaka('2026-09-01T08:00');

    expect(availableOccurrences([slot()], none, exactly, 1, false)).toHaveLength(0);
  });

  it('still offers tomorrow after today has closed', () => {
    const late = dhaka('2026-09-01T08:30');
    const result = availableOccurrences([slot()], none, late, 2, false);

    expect(result).toHaveLength(1);
    expect(toDateKey(result[0].date)).toBe('2026-09-02');
  });

  it('does not offer a morning window that afternoon', () => {
    // The bug this pins: a server on UTC read 13:00 in Dhaka as 07:00 and kept selling it.
    expect(availableOccurrences([slot()], none, dhaka('2026-09-01T13:00'), 1, false)).toHaveLength(
      0,
    );
  });

  it('is already on the new Dhaka day between midnight and 6am, when UTC is not', () => {
    // 02:00 on Wednesday in Dhaka is still Tuesday in UTC.
    const result = availableOccurrences(
      [slot({ daysOfWeek: [2] }), slot({ id: 'wednesday', daysOfWeek: [3] })],
      none,
      dhaka('2026-09-02T02:00'),
      1,
      false,
    );

    expect(result.map((o) => `${toDateKey(o.date)} ${o.slotId}`)).toEqual(['2026-09-02 wednesday']);
  });

  it('only offers the weekdays the window runs', () => {
    // From Tuesday, two days covers Tue and Wed. A Sunday-and-Thursday window runs on
    // neither, so nothing is offered.
    expect(
      availableOccurrences([slot({ daysOfWeek: [0, 4] })], none, tuesday7am, 2, false),
    ).toHaveLength(0);
  });

  it('picks up the matching weekday once the range reaches it', () => {
    // Thursday is two days after Tuesday, so a three-day range includes it exactly once.
    const result = availableOccurrences([slot({ daysOfWeek: [0, 4] })], none, tuesday7am, 3, false);

    expect(result.map((o) => toDateKey(o.date))).toEqual(['2026-09-03']);
  });

  it('counts capacity per window per day, not per window', () => {
    // Keyed literally rather than through occurrenceKey: building the input with the
    // function under test would make this pass whatever key format the code chose.
    const booked = new Map([['slot-1|2026-09-01', 20]]);
    const result = availableOccurrences([slot()], booked, tuesday7am, 2, false);

    // Today is full; tomorrow is a different van and still open.
    expect(result).toHaveLength(1);
    expect(toDateKey(result[0].date)).toBe('2026-09-02');
  });

  it('reports how many places are left', () => {
    const booked = new Map([['slot-1|2026-09-01', 18]]);
    const result = availableOccurrences([slot()], booked, tuesday7am, 1, false);

    expect(result[0].remaining).toBe(2);
  });

  it('hides a window with no places left', () => {
    const booked = new Map([['slot-1|2026-09-01', 20]]);

    expect(availableOccurrences([slot()], booked, tuesday7am, 1, false)).toHaveLength(0);
  });

  it('offers only cold-capable windows to a perishable basket', () => {
    // The van is the last link in the cold chain and the easiest to forget.
    const result = availableOccurrences(
      [slot({ id: 'dry' }), slot({ id: 'cold', supportsPerishable: true })],
      none,
      tuesday7am,
      1,
      true,
    );

    expect(result.map((o) => o.slotId)).toEqual(['cold']);
  });

  it('offers cold-capable windows to a dry basket too', () => {
    const result = availableOccurrences(
      [slot({ id: 'dry' }), slot({ id: 'cold', supportsPerishable: true })],
      none,
      tuesday7am,
      1,
      false,
    );

    expect([...result.map((o) => o.slotId)].sort((a, b) => a.localeCompare(b))).toEqual([
      'cold',
      'dry',
    ]);
  });

  it('orders by date then by time of day', () => {
    const result = availableOccurrences(
      [
        slot({ id: 'evening', startMinute: 18 * 60, endMinute: 20 * 60 }),
        slot({ id: 'morning', startMinute: 9 * 60, endMinute: 11 * 60 }),
      ],
      none,
      tuesday7am,
      2,
      false,
    );

    expect(result.map((o) => `${toDateKey(o.date)} ${o.slotId}`)).toEqual([
      '2026-09-01 morning',
      '2026-09-01 evening',
      '2026-09-02 morning',
      '2026-09-02 evening',
    ]);
  });

  it('crosses a month boundary correctly', () => {
    const lastDay = dhaka('2026-09-30T07:00');
    const result = availableOccurrences([slot()], none, lastDay, 2, false);

    expect(result.map((o) => toDateKey(o.date))).toEqual(['2026-09-30', '2026-10-01']);
  });

  it('returns nothing when no windows are configured', () => {
    expect(availableOccurrences([], none, tuesday7am, 7, false)).toEqual([]);
  });
});
