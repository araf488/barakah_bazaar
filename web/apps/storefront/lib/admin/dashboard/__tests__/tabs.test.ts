import { describe, expect, it } from 'vitest';

import { openTab, tabsFor } from '../rules';

describe('tabsFor', () => {
  it.each([
    [
      'SUPER_ADMIN',
      [
        'glance',
        'today',
        'queue',
        'stock',
        'sales',
        'profit',
        'products',
        'customers',
        'team',
        'activity',
      ],
    ],
    ['OPS', ['glance', 'today', 'queue', 'sales']],
    ['WAREHOUSE', ['glance', 'today', 'queue', 'stock']],
    ['MARKETING', ['glance', 'today', 'sales', 'products', 'customers']],
    ['SUPPORT', ['glance', 'today']],
  ] as const)('gives %s only the tabs it may see something on', (role, tabs) => {
    expect(tabsFor(role)).toEqual(tabs);
  });
});

describe('openTab', () => {
  it('opens the tab asked for', () => {
    expect(openTab('sales', 'OPS')).toBe('sales');
  });

  it('opens the charts when the role does not have the tab', () => {
    expect(openTab('team', 'OPS')).toBe('glance');
    expect(openTab('sales', 'WAREHOUSE')).toBe('glance');
  });
});
