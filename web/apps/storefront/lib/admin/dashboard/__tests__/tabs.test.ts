import { describe, expect, it } from 'vitest';

import { openTab, tabsFor } from '../rules';

describe('tabsFor', () => {
  it.each([
    [
      'SUPER_ADMIN',
      ['today', 'queue', 'stock', 'sales', 'profit', 'products', 'customers', 'team', 'activity'],
    ],
    ['OPS', ['today', 'queue', 'sales']],
    ['WAREHOUSE', ['today', 'queue', 'stock']],
    ['MARKETING', ['today', 'sales', 'products', 'customers']],
    ['SUPPORT', ['today']],
  ] as const)('gives %s only the tabs it may see something on', (role, tabs) => {
    expect(tabsFor(role)).toEqual(tabs);
  });
});

describe('openTab', () => {
  it('opens the tab asked for', () => {
    expect(openTab('sales', 'OPS')).toBe('sales');
  });

  it('opens Today when the role does not have the tab', () => {
    expect(openTab('team', 'OPS')).toBe('today');
    expect(openTab('sales', 'WAREHOUSE')).toBe('today');
  });
});
