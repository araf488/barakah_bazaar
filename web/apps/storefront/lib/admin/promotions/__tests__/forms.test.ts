import { describe, expect, it } from 'vitest';

import { type Parsed, parsePromotionForm } from '../forms';

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

const BASE = {
  type: 'PERCENTAGE',
  code: 'eid25',
  nameEn: 'Eid sale',
  percent: '25',
  startsAt: '2026-12-20T09:00',
};
const parse = (over: Record<string, string> = {}) => parsePromotionForm(form({ ...BASE, ...over }));
const message = (parsed: Parsed<unknown>) => (parsed.ok ? '' : parsed.message);

describe('parsePromotionForm, success', () => {
  it('reads a percentage code with every optional field empty', () => {
    expect(parse()).toEqual({
      ok: true,
      input: {
        code: 'EID25',
        nameEn: 'Eid sale',
        nameBn: null,
        type: 'PERCENTAGE',
        value: 25,
        minSubtotalPoysha: 0,
        maxDiscountPoysha: null,
        startsAt: '2026-12-20T03:00:00.000Z',
        endsAt: null,
        usageLimit: null,
        perCustomerLimit: null,
        isActive: false,
        isPublic: false,
      },
    });
  });

  it('reads every field of a percentage code, trimmed', () => {
    expect(
      parse({
        code: ' eid25 ',
        nameBn: ' ঈদ ',
        maxDiscount: '200',
        minSubtotal: '1000',
        endsAt: '2026-12-31T23:00',
        usageLimit: '500',
        perCustomerLimit: '1',
        isActive: 'on',
        isPublic: 'on',
      }),
    ).toEqual({
      ok: true,
      input: {
        code: 'EID25',
        nameEn: 'Eid sale',
        nameBn: 'ঈদ',
        type: 'PERCENTAGE',
        value: 25,
        minSubtotalPoysha: 100000,
        maxDiscountPoysha: 20000,
        startsAt: '2026-12-20T03:00:00.000Z',
        endsAt: '2026-12-31T17:00:00.000Z',
        usageLimit: 500,
        perCustomerLimit: 1,
        isActive: true,
        isPublic: true,
      },
    });
  });

  it('reads a fixed amount in taka as poysha', () => {
    expect(parse({ type: 'FIXED_AMOUNT', percent: '', amount: '99.50' })).toMatchObject({
      ok: true,
      input: { type: 'FIXED_AMOUNT', value: 9950, maxDiscountPoysha: null },
    });
  });

  it('reads free delivery as value 0, ignoring a typed amount and percent', () => {
    expect(parse({ type: 'FREE_DELIVERY', amount: '50', percent: '10' })).toMatchObject({
      ok: true,
      input: { type: 'FREE_DELIVERY', value: 0 },
    });
  });

  it.each(['FIXED_AMOUNT', 'FREE_DELIVERY'])('ignores a typed cap for %s', (type) => {
    expect(parse({ type, amount: '50', maxDiscount: '200' })).toMatchObject({
      ok: true,
      input: { maxDiscountPoysha: null },
    });
  });

  it('ignores even an unreadable cap for a code that is not a percentage', () => {
    expect(parse({ type: 'FREE_DELIVERY', maxDiscount: 'abc' }).ok).toBe(true);
  });

  it('takes isActive only from the checkbox value on', () => {
    expect(parse({ isActive: 'on' })).toMatchObject({ input: { isActive: true } });
    expect(parse({ isActive: 'yes' })).toMatchObject({ input: { isActive: false } });
  });

  it('shows a code to everyone only when that box is ticked', () => {
    expect(parse({ isPublic: 'on' })).toMatchObject({ input: { isPublic: true } });
    expect(parse({ isActive: 'on' })).toMatchObject({ input: { isPublic: false } });
  });
});

describe('parsePromotionForm, refusals', () => {
  it.each(['', 'BOGUS', 'percentage'])('refuses the type %j before anything else', (type) => {
    expect(message(parse({ type, code: '' }))).toBe(
      'Something in the form is not right. Reload the page and try again.',
    );
  });

  it('names the first problem in field order', () => {
    expect(message(parse({ code: '' }))).toBe('Enter the promo code.');
    expect(message(parse({ nameEn: '' }))).toBe('Enter the English name.');
    expect(message(parse({ code: 'x'.repeat(33) }))).toBe(
      'The code is too long: keep it to 32 characters.',
    );
    expect(message(parse({ nameEn: 'x'.repeat(121) }))).toBe(
      'The English name is too long: keep it to 120 characters.',
    );
    expect(message(parse({ nameBn: 'x'.repeat(121) }))).toBe(
      'The Bangla name is too long: keep it to 120 characters.',
    );
  });

  it('accepts a code and names at exactly their limits', () => {
    expect(parse({ code: 'x'.repeat(32), nameEn: 'y'.repeat(120) }).ok).toBe(true);
  });

  it('reports the empty code before anything later', () => {
    expect(message(parse({ code: '', percent: '', startsAt: '' }))).toBe('Enter the promo code.');
  });

  it.each(['0', '101', '12.5', '', 'abc', '-5'])('refuses the percent %j', (percent) => {
    expect(message(parse({ percent }))).toBe(
      'A percentage discount must be a whole number between 1 and 100.',
    );
  });

  it.each(['1', '100'])('accepts the percent %s', (percent) => {
    expect(parse({ percent }).ok).toBe(true);
  });

  it.each(['', '0', 'abc'])('refuses the fixed amount %j', (amount) => {
    expect(message(parse({ type: 'FIXED_AMOUNT', amount }))).toBe(
      'Enter the discount in taka, such as 100 or 99.50.',
    );
  });

  it.each(['abc', '-1'])('refuses the minimum basket %j', (minSubtotal) => {
    expect(message(parse({ minSubtotal }))).toBe(
      'Enter the minimum basket in taka, or leave it empty for no minimum.',
    );
  });

  it.each(['0', 'abc'])('refuses the cap %j', (maxDiscount) => {
    expect(message(parse({ maxDiscount }))).toBe(
      'Enter the most a customer can save in taka, or leave it empty for no cap.',
    );
  });

  it.each(['0', 'x', '1.5', '-3'])('refuses the total uses %j', (usageLimit) => {
    expect(message(parse({ usageLimit }))).toBe(
      'Total uses must be a whole number of 1 or more, or empty for no limit.',
    );
  });

  it.each(['0', 'x'])('refuses the uses per customer %j', (perCustomerLimit) => {
    expect(message(parse({ perCustomerLimit }))).toBe(
      'Uses per customer must be a whole number of 1 or more, or empty for no limit.',
    );
  });

  it('names total uses before uses per customer when both are bad', () => {
    expect(message(parse({ usageLimit: '0', perCustomerLimit: 'x' }))).toBe(
      'Total uses must be a whole number of 1 or more, or empty for no limit.',
    );
  });

  it.each(['', '2026-12-20', 'nonsense'])('refuses the start %j', (startsAt) => {
    expect(message(parse({ startsAt }))).toBe('Enter the date and time the code starts.');
  });

  it('refuses a half-typed end', () => {
    expect(message(parse({ endsAt: '2026-12-31' }))).toBe(
      'Enter a full end date and time, or leave both empty for no end.',
    );
  });

  it('refuses an end equal to or before the start', () => {
    expect(message(parse({ endsAt: '2026-12-20T09:00' }))).toBe(
      'The end date must be after the start date.',
    );
    expect(message(parse({ endsAt: '2026-12-19T09:00' }))).toBe(
      'The end date must be after the start date.',
    );
  });

  it('checks the discount before the extras, and the extras before the dates', () => {
    expect(message(parse({ percent: '0', minSubtotal: 'abc', startsAt: '' }))).toBe(
      'A percentage discount must be a whole number between 1 and 100.',
    );
    expect(message(parse({ minSubtotal: 'abc', startsAt: '' }))).toBe(
      'Enter the minimum basket in taka, or leave it empty for no minimum.',
    );
  });
});
