import { describe, expect, it } from 'vitest';

import { countLabel } from '../plural';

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
