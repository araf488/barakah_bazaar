import { describe, expect, it } from 'vitest';

import { activity } from '../../../../components/admin/dashboard/__tests__/fixtures';
import { describeActivity } from '../activity';
import type { Activity } from '../api';

const read = (overrides: Partial<Activity>): string => {
  const { before, target, after } = describeActivity(activity(overrides));
  return `${before}${target?.text ?? ''}${after}`;
};
const PACK = { targetType: 'Product', targetId: 'p-1', targetLabel: 'Miniket Rice, 5 kg' };

describe('describeActivity', () => {
  it.each([
    ['confirmed order BB-20261228-000041', {}],
    ['marked order BB-20261228-000041 delivered', { action: 'order.delivered' }],
    ['received 40 units of Miniket Rice, 5 kg', { action: 'stock.receipt', quantity: 40, ...PACK }],
    [
      'wrote off 1 unit of Miniket Rice, 5 kg as damaged',
      { action: 'stock.damage', quantity: -1, ...PACK },
    ],
    [
      'corrected the stock of Miniket Rice, 5 kg by +3',
      { action: 'stock.adjustment', quantity: 3, ...PACK },
    ],
    [
      'corrected the stock of Miniket Rice, 5 kg by -3',
      { action: 'stock.adjustment', quantity: -3, ...PACK },
    ],
    [
      'rejected a review of Ajwa Dates',
      { action: 'review.rejected', targetType: 'Review', targetLabel: 'Ajwa Dates' },
    ],
    [
      'disabled the account of Rafiq Ahmed',
      { action: 'staff.disabled', targetType: 'User', targetLabel: 'Rafiq Ahmed' },
    ],
    [
      'enabled the account of Rafiq Ahmed',
      { action: 'staff.enabled', targetType: 'User', targetLabel: 'Rafiq Ahmed' },
    ],
    [
      'signed Rafiq Ahmed out everywhere',
      { action: 'staff.signed_out', targetType: 'User', targetLabel: 'Rafiq Ahmed' },
    ],
    [
      'reset the two-step sign-in of Rafiq Ahmed',
      { action: 'staff.two_step_reset', targetType: 'User', targetLabel: 'Rafiq Ahmed' },
    ],
    [
      'changed their own name or phone',
      { action: 'staff.profile_updated', targetType: 'User', targetLabel: 'Rafiq Ahmed' },
    ],
    [
      'disabled the account of Mina Akter',
      { action: 'customer.disabled', targetType: 'Customer', targetLabel: 'Mina Akter' },
    ],
    [
      'made an account for a customer',
      { action: 'customer.created_by_staff', targetType: 'Customer', targetLabel: null },
    ],
    ['signed in', { action: 'auth.login', targetType: 'Session', targetLabel: null }],
    [
      'published a product',
      { action: 'product.published', targetType: 'Product', targetLabel: null },
    ],
    [
      'did “loyalty.created” on something',
      { action: 'loyalty.created', targetType: 'Loyalty', targetLabel: null },
    ],
  ])('says "%s"', (text, overrides) => {
    expect(read(overrides)).toBe(text);
  });

  it.each([
    ['Order', 'order.confirmed', '/admin/orders/t-1'],
    ['Product', 'product.updated', '/admin/catalog/t-1'],
    ['Promotion', 'promotion.created', '/admin/promotions/t-1'],
    ['Category', 'category.updated', '/admin/catalog/categories'],
    ['Review', 'review.published', '/admin/reviews?status=PUBLISHED'],
    ['Review', 'review.rejected', '/admin/reviews?status=REJECTED'],
    ['User', 'staff.role_changed', '/admin/staff/t-1'],
    ['User', 'customer.created_by_staff', '/admin/staff/t-1'],
    ['Customer', 'customer.disabled', '/admin/customers/t-1'],
    ['Customer', 'staff.role_changed', '/admin/customers/t-1'],
    ['StaffInvitation', 'staff.invited', '/admin/staff/invitations'],
    ['Product', 'variant.updated', '/admin/catalog/t-1'],
    ['Product', 'stock.receipt', '/admin/stock/t-1'],
    ['Product', 'stock.expiry', '/admin/stock/t-1'],
    ['Product', 'stock.low_level_changed', '/admin/stock/t-1'],
    ['Product', 'stock.cost_changed', '/admin/stock/t-1'],
    ['Warehouse', 'warehouse.created', '/admin/stock/hubs/t-1'],
    ['Warehouse', 'warehouse.deactivated', '/admin/stock/hubs/t-1'],
    ['DeliveryZone', 'delivery_zone.updated', '/admin/delivery/t-1'],
    ['DeliverySlot', 'delivery_slot.created', '/admin/delivery/slots/t-1'],
    ['Loyalty', 'loyalty.created', undefined],
  ])('opens a %s of %s at %s', (targetType, action, href) => {
    const described = describeActivity(
      activity({ targetType, action, targetId: 't-1', targetLabel: 'x' }),
    );
    expect(described.target?.href).toBe(href);
  });

  it('does not link to what is gone', () => {
    expect(describeActivity(activity({ targetLabel: null })).target).toEqual({
      text: 'an order',
      href: undefined,
    });
  });
});
