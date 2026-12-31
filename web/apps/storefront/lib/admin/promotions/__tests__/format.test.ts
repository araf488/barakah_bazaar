import { describe, expect, it } from 'vitest';

import type { AdminPromotion } from '../api';
import { describeDiscount, describeLimits, describeWindow, formatPromotionMoment } from '../format';

const promo = (over: Partial<AdminPromotion> = {}): AdminPromotion => ({
  id: 'p1',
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
  isActive: true,
  isPublic: false,
  ...over,
});

describe('formatPromotionMoment', () => {
  it('writes the date with its year, in Dhaka time', () => {
    expect(formatPromotionMoment('2026-12-20T03:00:00.000Z')).toBe('20 Dec 2026, 9:00 am');
    expect(formatPromotionMoment('2026-12-19T20:30:00.000Z')).toBe('20 Dec 2026, 2:30 am');
  });
});

describe('describeDiscount', () => {
  it('reads a percentage', () => {
    expect(describeDiscount(promo())).toBe('25% off');
  });

  it('reads a fixed amount in taka', () => {
    expect(describeDiscount(promo({ type: 'FIXED_AMOUNT', value: 9950 }))).toBe('৳99.50 off');
  });

  it('reads free delivery', () => {
    expect(describeDiscount(promo({ type: 'FREE_DELIVERY', value: 0 }))).toBe('Free delivery');
  });

  it('adds the cap and the minimum basket', () => {
    expect(describeDiscount(promo({ maxDiscountPoysha: 20000, minSubtotalPoysha: 100000 }))).toBe(
      '25% off, up to ৳200.00, on baskets of ৳1,000.00 or more',
    );
  });

  it('adds only the minimum when there is no cap', () => {
    expect(
      describeDiscount(promo({ type: 'FIXED_AMOUNT', value: 5000, minSubtotalPoysha: 50000 })),
    ).toBe('৳50.00 off, on baskets of ৳500.00 or more');
  });
});

describe('describeWindow', () => {
  it('reads a window with an end', () => {
    expect(describeWindow(promo({ endsAt: '2026-12-31T17:00:00.000Z' }))).toBe(
      '20 Dec 2026, 9:00 am to 31 Dec 2026, 11:00 pm',
    );
  });

  it('reads an open-ended window', () => {
    expect(describeWindow(promo())).toBe('From 20 Dec 2026, 9:00 am, no end date');
  });
});

describe('describeLimits', () => {
  it('is null with no limits', () => {
    expect(describeLimits(promo())).toBeNull();
  });

  it('reads one limit', () => {
    expect(describeLimits(promo({ usageLimit: 500 }))).toBe('Limited to 500 uses');
    expect(describeLimits(promo({ perCustomerLimit: 1 }))).toBe('1 per customer');
  });

  it('reads both limits', () => {
    expect(describeLimits(promo({ usageLimit: 500, perCustomerLimit: 1 }))).toBe(
      'Limited to 500 uses · 1 per customer',
    );
  });
});
