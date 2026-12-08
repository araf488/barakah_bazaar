import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
  usePathname: () => '/admin/orders',
}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/orders/api', () => ({
  listStaffOrders: vi.fn(),
  getStaffOrder: vi.fn(),
}));
vi.mock('../../../lib/admin/payments/api', () => ({
  listLedger: vi.fn(),
  getOrderPayments: vi.fn(),
}));
vi.mock('../../../lib/admin/orders/actions', () => ({}));
vi.mock('../../../lib/admin/payments/actions', () => ({}));

const { default: OrdersPage } = await import('../(portal)/orders/page');
const { default: OrderPage, generateMetadata } = await import('../(portal)/orders/[id]/page');
const { default: PaymentsPage } = await import('../(portal)/payments/page');
const { OrdersView } = await import('../../../components/admin/orders/OrdersView');
const { OrderDetailView } = await import('../../../components/admin/orders/OrderDetailView');
const { LedgerView } = await import('../../../components/admin/payments/LedgerView');
const { requireStaff } = await import('../../../lib/admin/session');
const { listStaffOrders, getStaffOrder } = await import('../../../lib/admin/orders/api');
const { listLedger, getOrderPayments } = await import('../../../lib/admin/payments/api');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const search = (values: Record<string, string>) => ({ searchParams: Promise.resolve(values) });
const staff = (role: string) => ({
  id: 'u1',
  email: 's@b.test',
  fullName: 'S',
  phoneVerified: false,
  role,
  createdAt: '2026-11-01',
});
const PAGE = {
  ok: true as const,
  data: {
    items: [],
    meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0, hasNextPage: false },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireStaff).mockResolvedValue(staff('OPS') as never);
});

describe('orders page', () => {
  it('is gated to the roles that run orders, returning to the filtered list', async () => {
    vi.mocked(listStaffOrders).mockResolvedValue(PAGE);

    const page = (await OrdersPage(search({ status: 'PLACED', search: 'Rahim' }))) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/orders?status=PLACED&search=Rahim', [
      'SUPER_ADMIN',
      'OPS',
    ]);
    expect(listStaffOrders).toHaveBeenCalledWith({ page: 1, status: 'PLACED', search: 'Rahim' });
    expect(page.type).toBe(OrdersView);
    expect(page.props.result).toBe(PAGE);
  });
});

describe('order page', () => {
  const params = { params: Promise.resolve({ id: 'order-1' }) };

  it('loads the order and its payments together for the view', async () => {
    const order = { ok: true as const, data: { id: 'order-1', orderNumber: 'BB-1' } as never };
    const payments = { ok: false as const, status: 503 };
    vi.mocked(getStaffOrder).mockResolvedValue(order);
    vi.mocked(getOrderPayments).mockResolvedValue(payments);

    const page = (await OrderPage(params)) as AnyElement;

    expect(requireStaff).toHaveBeenCalledWith('/admin/orders/order-1', ['SUPER_ADMIN', 'OPS']);
    expect(page.type).toBe(OrderDetailView);
    expect(page.props).toMatchObject({ order: order.data, payments });
  });

  it.each([404, 400])('is the portal’s 404 when the API answers %i', async (status) => {
    vi.mocked(getStaffOrder).mockResolvedValue({ ok: false, status });
    vi.mocked(getOrderPayments).mockResolvedValue({ ok: false, status });

    await expect(OrderPage(params)).rejects.toBe(NOT_FOUND);
  });

  it('shows an error, not a 404, when the API is down', async () => {
    vi.mocked(getStaffOrder).mockResolvedValue({ ok: false, status: 503 });
    vi.mocked(getOrderPayments).mockResolvedValue({ ok: false, status: 503 });

    const page = (await OrderPage(params)) as AnyElement;

    expect(page.props.role).toBe('alert');
    expect(page.props.children).toBe('This order could not be loaded just now.');
  });

  it('titles the tab with the order number', async () => {
    vi.mocked(getStaffOrder).mockResolvedValue({
      ok: true,
      data: { orderNumber: 'BB-20261208-000042' } as never,
    });

    await expect(generateMetadata(params)).resolves.toEqual({ title: 'BB-20261208-000042' });
  });
});

describe('payments page', () => {
  it('lets the roles that run orders read the ledger, settling only for a super admin', async () => {
    vi.mocked(listLedger).mockResolvedValue({
      ok: true,
      data: { items: [], total: 0, page: 1, pageSize: 25 },
    });

    const asOps = (await PaymentsPage(
      search({ status: 'PENDING', direction: 'REFUND' }),
    )) as AnyElement;
    expect(requireStaff).toHaveBeenCalledWith('/admin/payments?status=PENDING&direction=REFUND', [
      'SUPER_ADMIN',
      'OPS',
    ]);
    expect(asOps.type).toBe(LedgerView);
    expect(asOps.props.canResolve).toBe(false);

    vi.mocked(requireStaff).mockResolvedValue(staff('SUPER_ADMIN') as never);
    const asSuper = (await PaymentsPage(search({}))) as AnyElement;
    expect(asSuper.props.canResolve).toBe(true);
  });
});
