import { describe, expect, it } from 'vitest';

import { dhakaInputToIso, isoToDhakaInput, promotionState } from '../rules';

const NOW = new Date('2026-12-20T00:00:00.000Z');
const promo = (
  over: Partial<{ isActive: boolean; startsAt: string; endsAt: string | null }> = {},
) => ({
  isActive: true,
  startsAt: '2026-12-01T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  ...over,
});

describe('promotionState', () => {
  it('is OFF when switched off, whatever its dates', () => {
    expect(promotionState(promo({ isActive: false }), NOW)).toBe('OFF');
    expect(
      promotionState(promo({ isActive: false, startsAt: '2027-01-01T00:00:00.000Z' }), NOW),
    ).toBe('OFF');
  });

  it('is SCHEDULED before its start', () => {
    expect(promotionState(promo({ startsAt: '2026-12-21T00:00:00.000Z' }), NOW)).toBe('SCHEDULED');
  });

  it('is RUNNING from its start, and with no end date', () => {
    expect(promotionState(promo({ startsAt: NOW.toISOString() }), NOW)).toBe('RUNNING');
    expect(promotionState(promo(), NOW)).toBe('RUNNING');
    expect(promotionState(promo({ endsAt: null }), NOW)).toBe('RUNNING');
  });

  it('is ENDED after its end, and at the very instant it ends', () => {
    expect(promotionState(promo({ endsAt: '2026-12-19T00:00:00.000Z' }), NOW)).toBe('ENDED');
    expect(promotionState(promo({ endsAt: NOW.toISOString() }), NOW)).toBe('ENDED');
  });
});

describe('dhakaInputToIso', () => {
  it('reads a datetime-local value as Dhaka time (UTC+6)', () => {
    expect(dhakaInputToIso('2026-12-20T09:00')).toBe('2026-12-20T03:00:00.000Z');
  });

  it.each(['', '2026-12-20', '2026-13-40T99:99', '2026-12-20T09:00:00', 'soon'])(
    'refuses %j',
    (value) => {
      expect(dhakaInputToIso(value)).toBeNull();
    },
  );
});

describe('isoToDhakaInput', () => {
  it('writes a stored instant in Dhaka time', () => {
    expect(isoToDhakaInput('2026-12-20T03:00:00.000Z')).toBe('2026-12-20T09:00');
  });

  it('rolls over to the next Dhaka day', () => {
    expect(isoToDhakaInput('2026-12-19T20:30:00.000Z')).toBe('2026-12-20T02:30');
  });

  it('round-trips with dhakaInputToIso', () => {
    const typed = '2027-01-01T00:00';
    expect(isoToDhakaInput(dhakaInputToIso(typed)!)).toBe(typed);
  });
});
