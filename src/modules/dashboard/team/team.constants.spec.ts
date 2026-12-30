import { AuthConstants } from '../../auth/auth.constants';
import { ActivityKindByAction, TeamConstants } from './team.constants';

describe('ActivityKindByAction', () => {
  it.each([
    ['product.published', 'catalog'],
    ['payment.cash_collected', 'payments'],
    ['payment.approved', 'payments'],
    ['promotion.updated', 'promotions'],
    ['review.rejected', 'reviews'],
    ['warehouse.created', 'stock'],
    ['staff.role_changed', 'staff'],
    ['staff.disabled', 'staff'],
    ['staff.two_step_reset', 'staff'],
    ['staff.profile_updated', 'staff'],
    ['delivery_slot.updated', 'staff'],
    ['auth.settings_updated', 'staff'],
    ['auth.login_failed', 'sign-in'],
  ])('files %s under %s', (action, kind) => {
    expect((ActivityKindByAction as Record<string, string>)[action]).toBe(kind);
  });
});

describe('TeamConstants.ActiveWithinMinutes', () => {
  it('outlasts the gap between two stamps of a session in use', () => {
    expect(TeamConstants.ActiveWithinMinutes).toBeGreaterThanOrEqual(
      2 * AuthConstants.SessionTouchIntervalMinutes,
    );
  });
});
