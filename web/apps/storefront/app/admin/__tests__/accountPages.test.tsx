import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/account/securityActions', () => ({}));
vi.mock('../../../lib/admin/account/actions', () => ({}));
vi.mock('../../../lib/admin/account/api', () => ({ getStaffDevices: vi.fn() }));

const { default: AccountPage } = await import('../(portal)/account/page');
const { default: SecurityPage } = await import('../(portal)/account/security/page');
const { ProfileView } = await import('../../../components/admin/account/ProfileView');
const { SecurityView } = await import('../../../components/admin/account/SecurityView');
const { requireStaff } = await import('../../../lib/admin/session');
const { getStaffDevices } = await import('../../../lib/admin/account/api');

const REFUSED = new Error('NEXT_REDIRECT');
const DEVICES = { ok: false as const };
const USER = {
  id: 'u1',
  email: 'rahim@barakah.test',
  fullName: 'Rahim Uddin',
  phoneVerified: false,
  role: 'WAREHOUSE' as const,
  createdAt: '2026-11-01',
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue(USER);
  vi.mocked(getStaffDevices).mockResolvedValue(DEVICES);
});

it('opens the profile for every staff role', async () => {
  const page = (await AccountPage()) as ReactElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/account');
  expect(page.type).toBe(ProfileView);
  expect(page.props).toEqual({ user: USER });
});

it('opens the password and devices for every staff role', async () => {
  const page = (await SecurityPage()) as ReactElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/account/security');
  expect(page.type).toBe(SecurityView);
  expect(page.props).toEqual({ devices: DEVICES });
});

it('reads nothing for anyone signed out', async () => {
  vi.mocked(requireStaff).mockRejectedValue(REFUSED);

  await expect(AccountPage()).rejects.toBe(REFUSED);
  await expect(SecurityPage()).rejects.toBe(REFUSED);
  expect(getStaffDevices).not.toHaveBeenCalled();
});
