import { describe, expect, it } from 'vitest';

import { STAFF_ROLES } from '../../roles';
import {
  canOpenOrders,
  canOpenProducts,
  canOpenSlots,
  canSee,
  DASHBOARD_SECTIONS,
  type DashboardSectionKey,
} from '../rules';

const seenBy = (role: (typeof STAFF_ROLES)[number]) =>
  (Object.keys(DASHBOARD_SECTIONS) as DashboardSectionKey[]).filter((key) => canSee(key, role));

describe('dashboard sections', () => {
  it('gives each role exactly the sections the API answers it', () => {
    expect(seenBy('SUPER_ADMIN')).toEqual([
      'today',
      'problems',
      'stock',
      'reviews',
      'sales',
      'catalog',
      'promotions',
      'customers',
      'newCustomers',
      'profit',
      'staff',
    ]);
    expect(seenBy('OPS')).toEqual(['today', 'problems', 'sales']);
    expect(seenBy('WAREHOUSE')).toEqual(['today', 'stock']);
    expect(seenBy('MARKETING')).toEqual(['reviews', 'sales', 'catalog', 'promotions', 'customers']);
    expect(seenBy('SUPPORT')).toEqual(['problems', 'newCustomers']);
  });

  it('links orders, products and slots only for the roles whose pages those are', () => {
    expect(STAFF_ROLES.filter(canOpenOrders)).toEqual(['SUPER_ADMIN', 'OPS']);
    expect(STAFF_ROLES.filter(canOpenProducts)).toEqual(['SUPER_ADMIN', 'MARKETING']);
    expect(STAFF_ROLES.filter(canOpenSlots)).toEqual(['SUPER_ADMIN', 'OPS']);
  });
});
