import type { ReactElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/settings/actions', () => ({}));
vi.mock('../../../lib/admin/settings/api', () => ({ getAuthSettings: vi.fn() }));
vi.mock('../../../lib/admin/audit/api', () => ({ getAuditNames: vi.fn(), listAudit: vi.fn() }));

const { default: AuditPage } = await import('../(portal)/audit-log/page');
const { default: SettingsPage } = await import('../(portal)/sign-in-settings/page');
const { AuditView } = await import('../../../components/admin/audit/AuditView');
const { SettingsView } = await import('../../../components/admin/settings/SettingsView');
const { requireStaff } = await import('../../../lib/admin/session');
const { getAuthSettings } = await import('../../../lib/admin/settings/api');
const { getAuditNames, listAudit } = await import('../../../lib/admin/audit/api');

const ROLES = ['SUPER_ADMIN'];
const REFUSED = new Error('NEXT_NOT_FOUND');
const FAILED = { ok: false as const, status: 503 };
const NAMES = { people: [], byId: {} };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listAudit).mockResolvedValue(FAILED);
  vi.mocked(getAuditNames).mockResolvedValue(NAMES);
  vi.mocked(getAuthSettings).mockResolvedValue(FAILED);
});

it('gates the audit log for super admins, returning to it as it was filtered', async () => {
  const page = (await AuditPage({
    searchParams: Promise.resolve({ what: 'Product', page: '2' }),
  })) as ReactElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/audit-log?what=Product&page=2', ROLES);
  expect(listAudit).toHaveBeenCalledWith({ page: 2, what: 'Product' });
  expect(page.type).toBe(AuditView);
  expect(page.props).toEqual({
    query: { page: 2, what: 'Product' },
    result: FAILED,
    names: NAMES,
  });
});

it('gates the sign-in settings for super admins', async () => {
  const page = (await SettingsPage()) as ReactElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/sign-in-settings', ROLES);
  expect(page.type).toBe(SettingsView);
  expect(page.props).toEqual({ result: FAILED });
});

it('reads nothing for anyone else', async () => {
  vi.mocked(requireStaff).mockRejectedValue(REFUSED);

  await expect(AuditPage({})).rejects.toBe(REFUSED);
  await expect(SettingsPage()).rejects.toBe(REFUSED);
  expect(listAudit).not.toHaveBeenCalled();
  expect(getAuthSettings).not.toHaveBeenCalled();
});
