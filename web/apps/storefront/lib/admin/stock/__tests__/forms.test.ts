import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  parseAdjustmentForm,
  parseBatchCostForm,
  parseLowLevelForm,
  parseReceiptForm,
  parseWriteOffForm,
} from '../forms';
import { expiryDateToIso } from '../rules';

const INVALID = 'Something in the form is not right. Reload the page and try again.';
const LEVEL = 'Enter a whole number from 0 to 1,000,000, or leave it empty for the default.';
const COST = 'Enter the cost in taka, up to 1,000,000, such as 450 or 450.50, or leave it empty.';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

describe('parseLowLevelForm', () => {
  const ids = { warehouseId: 'h1', variantId: 'v1' };

  it.each([
    ['12', 12],
    [' 0 ', 0],
    ['1000000', 1_000_000],
    ['', null],
    ['  ', null],
  ])('reads %j as %j', (level, reorderLevel) => {
    expect(parseLowLevelForm(form({ ...ids, level }))).toEqual({
      ok: true,
      input: { ...ids, reorderLevel },
    });
  });

  it.each(['-1', '2.5', '1000001', 'five', '1e3', '1,000'])('refuses %j', (level) => {
    expect(parseLowLevelForm(form({ ...ids, level }))).toEqual({ ok: false, message: LEVEL });
  });

  it.each(['warehouseId', 'variantId'])('refuses a form with no %s', (missing) => {
    expect(parseLowLevelForm(form({ ...ids, level: '3', [missing]: '' }))).toEqual({
      ok: false,
      message: INVALID,
    });
  });
});

describe('parseBatchCostForm', () => {
  it.each([
    ['450', 45000],
    ['450.5', 45050],
    ['0', 0],
    ['1000000', 100_000_000],
    ['', null],
  ])('reads %j taka as %j poysha', (cost, unitCostPoysha) => {
    expect(parseBatchCostForm(form({ batchId: 'b1', cost }))).toEqual({
      ok: true,
      input: { batchId: 'b1', unitCostPoysha },
    });
  });

  it.each(['-1', '1.234', '1000000.01', 'abc', '1,200'])('refuses %j', (cost) => {
    expect(parseBatchCostForm(form({ batchId: 'b1', cost }))).toEqual({
      ok: false,
      message: COST,
    });
  });

  it('refuses a form with no batch', () => {
    expect(parseBatchCostForm(form({ cost: '1' }))).toEqual({ ok: false, message: INVALID });
  });
});

const QUANTITY = 'Enter how many as a whole number from 1 to 1,000,000.';
const NOTE_LONG = 'The note can be at most 500 characters.';

describe('expiryDateToIso', () => {
  it('is the last instant of the printed day in Dhaka', () => {
    expect(expiryDateToIso('2027-01-01')).toBe('2027-01-01T17:59:59.999Z');
    expect(expiryDateToIso('2028-02-29')).toBe('2028-02-29T17:59:59.999Z');
  });

  it.each(['', '01/01/2027', '2027-02-30', '2027-13-01', '20270-01-01', '2027-01-01T00:00'])(
    'cannot read %j',
    (value) => {
      expect(expiryDateToIso(value)).toBeNull();
    },
  );
});

describe('parseReceiptForm', () => {
  // 10:00 on 29 Dec in Dhaka.
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-29T04:00:00.000Z') }));
  afterEach(() => vi.useRealTimers());

  const least = { variantId: 'v1', warehouseId: 'h1', quantity: '40' };

  it('reads a full delivery', () => {
    expect(
      parseReceiptForm(
        form({ ...least, expiry: '2027-01-15', lot: ' LOT-7 ', cost: '450.50', note: ' Van 2 ' }),
      ),
    ).toEqual({
      ok: true,
      input: {
        variantId: 'v1',
        warehouseId: 'h1',
        quantity: 40,
        expiresAt: '2027-01-15T17:59:59.999Z',
        batchCode: 'LOT-7',
        unitCostPoysha: 45050,
        note: 'Van 2',
      },
    });
  });

  it('leaves out what was left empty', () => {
    expect(parseReceiptForm(form(least))).toEqual({
      ok: true,
      input: {
        variantId: 'v1',
        warehouseId: 'h1',
        quantity: 40,
        expiresAt: null,
        batchCode: null,
        unitCostPoysha: null,
        note: null,
      },
    });
  });

  it('takes goods that expire today, which are good until midnight', () => {
    expect(parseReceiptForm(form({ ...least, expiry: '2026-12-29' }))).toMatchObject({
      ok: true,
      input: { expiresAt: '2026-12-29T17:59:59.999Z' },
    });
  });

  it.each([
    [{ variantId: '' }, INVALID],
    [{ warehouseId: '' }, 'Choose the hub.'],
    [{ quantity: '' }, QUANTITY],
    [{ quantity: '0' }, QUANTITY],
    [{ quantity: '2.5' }, QUANTITY],
    [{ quantity: '-4' }, QUANTITY],
    [{ quantity: '1000001' }, QUANTITY],
    [{ expiry: '2027-02-30' }, 'Enter the expiry date as printed on the pack.'],
    [
      { expiry: '2026-12-28' },
      'That expiry date has already passed, so these units cannot be put on sale.',
    ],
    [{ lot: 'x'.repeat(61) }, 'The lot number can be at most 60 characters.'],
    [{ cost: 'abc' }, COST],
    [{ note: 'x'.repeat(501) }, NOTE_LONG],
  ])('refuses %j', (over, message) => {
    expect(parseReceiptForm(form({ ...least, ...over }))).toEqual({ ok: false, message });
  });

  it('takes the longest of everything', () => {
    expect(
      parseReceiptForm(
        form({ ...least, quantity: '1000000', lot: 'x'.repeat(60), note: 'x'.repeat(500) }),
      ),
    ).toMatchObject({ ok: true, input: { quantity: 1_000_000 } });
  });
});

describe('parseAdjustmentForm', () => {
  const good = {
    warehouseId: 'h1',
    variantId: 'v1',
    change: 'fewer',
    quantity: '3',
    note: ' Recount ',
  };

  it.each([
    ['fewer', 'ADJUSTMENT', -3],
    ['more', 'ADJUSTMENT', 3],
    ['damaged', 'DAMAGE', -3],
    ['expired', 'EXPIRY', -3],
    ['returned', 'RETURN', 3],
  ])('sends "%s" as %s with %i', (change, reason, delta) => {
    expect(parseAdjustmentForm(form({ ...good, change }))).toEqual({
      ok: true,
      input: { warehouseId: 'h1', variantId: 'v1', delta, reason, note: 'Recount' },
    });
  });

  it.each([
    [{ warehouseId: '' }, INVALID],
    [{ variantId: '' }, INVALID],
    [{ change: '' }, 'Choose what happened.'],
    [{ change: 'toString' }, 'Choose what happened.'],
    [{ quantity: '0' }, QUANTITY],
    [{ note: '  ' }, 'Say why the count is changing.'],
    [{ note: 'x'.repeat(501) }, NOTE_LONG],
  ])('refuses %j', (over, message) => {
    expect(parseAdjustmentForm(form({ ...good, ...over }))).toEqual({ ok: false, message });
  });
});

describe('parseWriteOffForm', () => {
  it('leaves the number out for a whole batch, so that what is left decides', () => {
    expect(
      parseWriteOffForm(form({ batchId: 'b1', reason: 'EXPIRY', all: '1', quantity: '2' })),
    ).toEqual({
      ok: true,
      input: { batchId: 'b1', reason: 'EXPIRY', note: null },
    });
  });

  it('reads part of a batch', () => {
    expect(
      parseWriteOffForm(form({ batchId: 'b1', reason: 'DAMAGE', quantity: '2', note: 'Leaked' })),
    ).toEqual({
      ok: true,
      input: { batchId: 'b1', reason: 'DAMAGE', quantity: 2, note: 'Leaked' },
    });
  });

  it.each([
    [{ batchId: '' }, INVALID],
    [{ reason: 'RETURN' }, INVALID],
    [{ quantity: '' }, QUANTITY],
    [{ quantity: '0' }, QUANTITY],
    [{ note: 'x'.repeat(501) }, NOTE_LONG],
  ])('refuses %j', (over, message) => {
    expect(
      parseWriteOffForm(form({ batchId: 'b1', reason: 'DAMAGE', quantity: '2', ...over })),
    ).toEqual({ ok: false, message });
  });
});
