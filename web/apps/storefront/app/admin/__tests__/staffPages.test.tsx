import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/staff/actions', () => ({}));
vi.mock('../../../lib/admin/customers/actions', () => ({}));
vi.mock('../../../lib/admin/staff/api', () => ({
  listStaff: vi.fn(),
  getStaffMember: vi.fn(),
  listInvitations: vi.fn(),
}));

const { default: StaffPage } = await import('../(portal)/staff/page');
const { default: MemberPage, generateMetadata } = await import('../(portal)/staff/[id]/page');
const { default: InvitationsPage } = await import('../(portal)/staff/invitations/page');
const { StaffView } = await import('../../../components/admin/staff/StaffView');
const { StaffMemberView } = await import('../../../components/admin/staff/StaffMemberView');
const { InvitationsView } = await import('../../../components/admin/staff/InvitationsView');
const { requireStaff } = await import('../../../lib/admin/session');
const { getStaffMember, listInvitations, listStaff } = await import('../../../lib/admin/staff/api');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const ROLES = ['SUPER_ADMIN'];
const FAILED = { ok: false as const, status: 503 };
const account = (id = 'u1', fullName: string | null = 'Nadia Islam') => ({
  ok: true as const,
  data: { id, role: 'OPS', fullName, email: 'nadia@example.com' } as never,
});
const props = (query: Record<string, string> = {}) => ({
  params: Promise.resolve({ id: 'u1' }),
  searchParams: Promise.resolve(query),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue({ id: 'me', role: 'SUPER_ADMIN' } as never);
});

it('gates the staff list for super admins, returning to it as it was filtered', async () => {
  vi.mocked(listStaff).mockResolvedValue(FAILED);

  const page = (await StaffPage({
    searchParams: Promise.resolve({ role: 'OPS', search: 'nadia' }),
  })) as AnyElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/staff?role=OPS&search=nadia', ROLES);
  expect(listStaff).toHaveBeenCalledWith({ page: 1, role: 'OPS', search: 'nadia' });
  expect(page.type).toBe(StaffView);
  expect(page.props).toMatchObject({ result: FAILED, selfId: 'me' });
});

it('gates the invitations for super admins', async () => {
  vi.mocked(listInvitations).mockResolvedValue(FAILED);

  const page = (await InvitationsPage({
    searchParams: Promise.resolve({ show: 'open' }),
  })) as AnyElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/staff/invitations?show=open', ROLES);
  expect(listInvitations).toHaveBeenCalledWith({ page: 1, filter: 'open' });
  expect(page.type).toBe(InvitationsView);
});

describe('staff member page', () => {
  it.each([
    ['u1', false],
    ['me', true],
  ])('shows %s, as your own account: %s', async (id, isSelf) => {
    vi.mocked(getStaffMember).mockResolvedValue(account(id));

    const page = (await MemberPage(props())) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/staff/u1', ROLES);
    expect(page.type).toBe(StaffMemberView);
    expect(page.props).toMatchObject({ member: { id }, isSelf, hasJustJoined: false });
  });

  it('knows when the account has just become staff', async () => {
    vi.mocked(getStaffMember).mockResolvedValue(account());

    const page = (await MemberPage(props({ moved: '1' }))) as AnyElement;

    expect(page.props.hasJustJoined).toBe(true);
  });

  it.each([400, 404])('is the portal’s 404 when the answer is %i', async (status) => {
    vi.mocked(getStaffMember).mockResolvedValue({ ok: false, status });

    await expect(MemberPage(props())).rejects.toBe(NOT_FOUND);
    await expect(generateMetadata(props())).resolves.toEqual({});
  });

  it('shows an error, not a 404, when the API is down', async () => {
    vi.mocked(getStaffMember).mockResolvedValue(FAILED);

    const page = (await MemberPage(props())) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This account could not be loaded just now.');
  });

  it('titles the tab with their name, or their email', async () => {
    vi.mocked(getStaffMember).mockResolvedValue(account());
    await expect(generateMetadata(props())).resolves.toEqual({ title: 'Nadia Islam' });

    vi.mocked(getStaffMember).mockResolvedValue(account('u1', null));
    await expect(generateMetadata(props())).resolves.toEqual({ title: 'nadia@example.com' });
  });
});
