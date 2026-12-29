import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/customers/actions', () => ({}));
vi.mock('../../../lib/admin/staff/actions', () => ({}));
vi.mock('../../../lib/admin/customers/api', async (original) => ({
  ...(await original<typeof import('../../../lib/admin/customers/api')>()),
  listCustomers: vi.fn(),
  getCustomer: vi.fn(),
  getCustomerOrders: vi.fn(),
}));

const { default: CustomersPage } = await import('../(portal)/customers/page');
const { default: NewCustomerPage } = await import('../(portal)/customers/new/page');
const { default: CustomerPage, generateMetadata } = await import('../(portal)/customers/[id]/page');
const { CustomersView } = await import('../../../components/admin/customers/CustomersView');
const { CustomerView, NewCustomerView } =
  await import('../../../components/admin/customers/CustomerView');
const { requireStaff } = await import('../../../lib/admin/session');
const { getCustomer, getCustomerOrders, listCustomers } =
  await import('../../../lib/admin/customers/api');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const ROLES = ['SUPER_ADMIN', 'SUPPORT'];
const FAILED = { ok: false as const, status: 503 };
const account = (role = 'CUSTOMER') => ({
  ok: true as const,
  data: { id: 'c1', role, fullName: 'Rahim Uddin' } as never,
});
const props = (query: Record<string, string> = {}) => ({
  params: Promise.resolve({ id: 'c1' }),
  searchParams: Promise.resolve(query),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue({ role: 'SUPPORT' } as never);
  vi.mocked(getCustomerOrders).mockResolvedValue({ ok: true, data: [] });
});

it('gates the list, returning to it as it was filtered', async () => {
  vi.mocked(listCustomers).mockResolvedValue(FAILED);

  const page = (await CustomersPage({
    searchParams: Promise.resolve({ show: 'disabled', search: 'rahim' }),
  })) as AnyElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/customers?show=disabled&search=rahim', ROLES);
  expect(listCustomers).toHaveBeenCalledWith({ page: 1, filter: 'disabled', search: 'rahim' });
  expect(page.type).toBe(CustomersView);
  expect(page.props.result).toBe(FAILED);
});

it('gates the new customer form', async () => {
  const page = (await NewCustomerPage()) as AnyElement;

  expect(requireStaff).toHaveBeenCalledWith('/admin/customers/new', ROLES);
  expect(page.type).toBe(NewCustomerView);
});

describe('customer page', () => {
  it.each([
    ['SUPPORT', false],
    ['SUPER_ADMIN', true],
  ])('shows the account to %s, orders and roles: %s', async (role, isSuperAdmin) => {
    vi.mocked(requireStaff).mockResolvedValue({ role } as never);
    vi.mocked(getCustomer).mockResolvedValue(account());

    const page = (await CustomerPage(props({ email: 'off' }))) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/customers/c1', ROLES);
    expect(page.type).toBe(CustomerView);
    expect(page.props).toMatchObject({
      customer: { id: 'c1' },
      orders: { ok: true, data: [] },
      passwordEmail: 'off',
      hasLeftStaff: false,
      canOpenOrders: isSuperAdmin,
      canMakeStaff: isSuperAdmin,
    });
  });

  it('knows when the account has just stopped being staff', async () => {
    vi.mocked(getCustomer).mockResolvedValue(account());

    const page = (await CustomerPage(props({ moved: '1' }))) as AnyElement;

    expect(page.props.hasLeftStaff).toBe(true);
  });

  it.each([400, 403, 404])('is the portal’s 404 when the API answers %i', async (status) => {
    vi.mocked(getCustomer).mockResolvedValue({ ok: false, status });

    await expect(CustomerPage(props())).rejects.toBe(NOT_FOUND);
  });

  it('is a 404 for a staff account a super admin may read', async () => {
    vi.mocked(getCustomer).mockResolvedValue(account('OPS'));

    await expect(CustomerPage(props())).rejects.toBe(NOT_FOUND);
    await expect(generateMetadata(props())).resolves.toEqual({});
  });

  it('shows an error, not a 404, when the API is down', async () => {
    vi.mocked(getCustomer).mockResolvedValue(FAILED);

    const page = (await CustomerPage(props())) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This customer could not be loaded just now.');
  });

  it('titles the tab with the customer’s name', async () => {
    vi.mocked(getCustomer).mockResolvedValue(account());

    await expect(generateMetadata(props())).resolves.toEqual({ title: 'Rahim Uddin' });
  });
});
