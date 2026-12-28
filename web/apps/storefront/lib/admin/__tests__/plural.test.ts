import { describe, expect, it } from 'vitest';

import { countLabel, fill } from '../plural';

const ORDERS = { one: '{count} order', other: '{count} orders' };

describe('countLabel', () => {
  it.each([
    [0, '0 orders'],
    [1, '1 order'],
    [2, '2 orders'],
    [26, '26 orders'],
  ])('says %i as %j', (count, label) => {
    expect(countLabel(ORDERS, count)).toBe(label);
  });
});

describe('fill', () => {
  it('puts every value in its place, zero included', () => {
    expect(fill('{booked} of {capacity} booked', { booked: 0, capacity: 20 })).toBe(
      '0 of 20 booked',
    );
  });
});
