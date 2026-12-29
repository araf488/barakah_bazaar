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
    ['User', 'staff.role_changed', undefined],
    ['Product', 'variant.updated', '/admin/catalog/t-1'],
    ['Product', 'stock.receipt', '/admin/stock/t-1'],
    ['Product', 'stock.expiry', '/admin/stock/t-1'],
    ['Product', 'stock.low_level_changed', '/admin/stock/t-1'],
    ['Product', 'stock.cost_changed', '/admin/stock/t-1'],
    ['Warehouse', 'warehouse.created', '/admin/stock/hubs/t-1'],
    ['Warehouse', 'warehouse.deactivated', '/admin/stock/hubs/t-1'],
    ['DeliveryZone', 'zone.updated', undefined],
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
