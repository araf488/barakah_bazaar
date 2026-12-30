import { screen, within } from '@testing-library/react';
import { prerender } from 'react-dom/static.edge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  activityPage,
  board,
  catalog,
  customers,
  newCustomer,
  problems,
  profit,
  promotions,
  sales,
  staffReport,
  stock,
} from '../../../components/admin/dashboard/__tests__/fixtures';
import type { StaffRole } from '../../../lib/admin/roles';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../../../lib/admin/actions', () => ({}));
vi.mock('../../../lib/admin/session', () => ({ requireStaff: vi.fn() }));
vi.mock('../../../lib/admin/dashboard/api', () => ({
  getTodayBoard: vi.fn(),
  getProblems: vi.fn(),
  getStockAlerts: vi.fn(),
  getWaitingReviews: vi.fn(),
  getSales: vi.fn(),
  getCatalogReport: vi.fn(),
  getPromotionReport: vi.fn(),
  getCustomerReport: vi.fn(),
  getProfit: vi.fn(),
  getNewCustomers: vi.fn(),
  getStaffReport: vi.fn(),
  getActivity: vi.fn(),
}));

const { default: OverviewPage, metadata } = await import('../(portal)/page');
const { requireStaff } = await import('../../../lib/admin/session');
const api = await import('../../../lib/admin/dashboard/api');

/** Renders the page on the server, every section's data included, and puts it in the document. */
const open = async (role: StaffRole, params: Record<string, string> = {}) => {
  vi.mocked(requireStaff).mockResolvedValue({
    id: 'u1',
    email: 'rahim@barakah.test',
    fullName: 'Rahim Uddin',
    phoneVerified: false,
    role,
    createdAt: '2026-11-01',
  });
  const page = await OverviewPage({ searchParams: Promise.resolve(params) });
  // A large section is otherwise sent hidden, for a script to put in place, and no script runs here.
  const { prelude } = await prerender(page, { progressiveChunkSize: Number.MAX_SAFE_INTEGER });
  const html = await new Response(prelude).text();
  const streamed = new DOMParser().parseFromString(html, 'text/html');
  document.body.innerHTML = streamed.body.innerHTML;
};
const SALES_CARDS = [
  'Sales by day',
  'Orders by hour of the day',
  'Payment methods',
  'Busiest areas',
];
const CATALOG_CARDS = ['Best sellers', 'Not selling', 'Top categories', 'Ratings'];
const readsAsked = () =>
  Object.entries(api)
    .filter(([, read]) => vi.mocked(read as () => unknown).mock.calls.length > 0)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b));
const cardTitles = () =>
  screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTodayBoard).mockResolvedValue({ ok: true, data: board() });
  vi.mocked(api.getProblems).mockResolvedValue({ ok: true, data: problems() });
  vi.mocked(api.getStockAlerts).mockResolvedValue({ ok: true, data: stock() });
  vi.mocked(api.getWaitingReviews).mockResolvedValue({
    ok: true,
    data: { waiting: 0, oldestCreatedAt: null },
  });
  vi.mocked(api.getSales).mockResolvedValue({ ok: true, data: sales() });
  vi.mocked(api.getCatalogReport).mockResolvedValue({ ok: true, data: catalog() });
  vi.mocked(api.getPromotionReport).mockResolvedValue({ ok: true, data: promotions() });
  vi.mocked(api.getCustomerReport).mockResolvedValue({ ok: true, data: customers() });
  vi.mocked(api.getProfit).mockResolvedValue({ ok: true, data: profit() });
  vi.mocked(api.getNewCustomers).mockResolvedValue({ ok: true, data: { items: [newCustomer()] } });
  vi.mocked(api.getStaffReport).mockResolvedValue({ ok: true, data: staffReport() });
  vi.mocked(api.getActivity).mockResolvedValue({ ok: true, data: activityPage() });
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('overview page', () => {
  it('greets the staff member, with their role and email on one line', async () => {
    await open('WAREHOUSE');

    expect(requireStaff).toHaveBeenCalledWith('/admin');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome back, Rahim Uddin' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Warehouse/)).toHaveTextContent('Warehouse, rahim@barakah.test');
    expect(metadata).toEqual({ title: 'Overview' });
  });

  it.each([
    [
      'SUPER_ADMIN',
      'glance',
      [
        'Visitors, registrations and orders by day',
        'Sales by day',
        'Sales by category, last 7 days',
        'Customers ordering, last 7 days',
        'Orders by status, last 7 days',
        'Payment methods',
        'Stock health',
      ],
    ],
    [
      'OPS',
      'glance',
      [
        'Visitors, registrations and orders by day',
        'Orders by day',
        'Orders by hour of the day',
        'Orders by status, last 7 days',
        'Payment methods',
      ],
    ],
    [
      'WAREHOUSE',
      'glance',
      [
        'Visitors, registrations and orders by day',
        'Orders by status, last 7 days',
        'Stock health',
      ],
    ],
    [
      'MARKETING',
      'glance',
      [
        'Visitors, registrations and orders by day',
        'Sales by day',
        'Sales by category, last 7 days',
        'Customers ordering, last 7 days',
        'Orders by status, last 7 days',
        'Payment methods',
      ],
    ],
    [
      'SUPPORT',
      'glance',
      [
        'Visitors, registrations and orders by day',
        'Customers ordering, last 7 days',
        'Orders by status, last 7 days',
      ],
    ],
    ['SUPER_ADMIN', 'today', ['Delivery slots', 'Problems', 'Reviews waiting']],
    ['SUPER_ADMIN', 'queue', ['Ship first']],
    ['SUPER_ADMIN', 'stock', ['Stock alerts']],
    ['SUPER_ADMIN', 'sales', SALES_CARDS],
    ['SUPER_ADMIN', 'profit', ['Profit estimate']],
    ['SUPER_ADMIN', 'products', CATALOG_CARDS],
    ['SUPER_ADMIN', 'customers', ['Who is ordering', 'Promo codes', 'Newest customers']],
    ['SUPER_ADMIN', 'team', ['Team now', 'Order speed', 'Security, last 7 days']],
    ['OPS', 'today', ['Delivery slots', 'Problems']],
    ['OPS', 'queue', ['Ship first']],
    ['OPS', 'sales', SALES_CARDS],
    ['WAREHOUSE', 'today', ['Delivery slots']],
    ['WAREHOUSE', 'queue', ['Picking list']],
    ['WAREHOUSE', 'stock', ['Stock alerts']],
    ['MARKETING', 'today', ['Reviews waiting']],
    ['MARKETING', 'sales', SALES_CARDS],
    ['MARKETING', 'products', CATALOG_CARDS],
    ['MARKETING', 'customers', ['Who is ordering', 'Promo codes']],
    ['SUPPORT', 'today', ['Problems', 'Newest customers']],
  ] as const)('shows %s, on the %s tab, only its own cards', async (role, tab, titles) => {
    await open(role, { tab });
    expect(cardTitles()).toEqual(titles);
  });

  it.each([
    ['glance', []],
    ['today', ['getTodayBoard', 'getProblems', 'getWaitingReviews']],
    ['stock', ['getStockAlerts']],
    ['queue', ['getTodayBoard']],
    ['sales', ['getSales']],
    ['profit', ['getProfit']],
    ['products', ['getCatalogReport']],
    ['customers', ['getPromotionReport', 'getCustomerReport', 'getNewCustomers']],
    ['team', ['getStaffReport']],
    ['activity', ['getStaffReport', 'getActivity']],
  ] as const)('asks, on the %s tab, for nothing another tab shows', async (tab, asked) => {
    await open('SUPER_ADMIN', { tab });
    expect(readsAsked()).toEqual([...asked].sort((a, b) => a.localeCompare(b)));
  });

  it.each([
    ['OPS', 'stock'],
    ['OPS', 'team'],
    ['OPS', 'profit'],
    ['MARKETING', 'queue'],
    ['WAREHOUSE', 'sales'],
    ['MARKETING', 'stock'],
    ['MARKETING', 'activity'],
    ['SUPPORT', 'customers'],
  ] as const)('opens the charts for %s, who has no %s tab', async (role, tab) => {
    await open(role, { tab });

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('At a glance');
    expect(readsAsked()).toEqual([]);
  });

  it('marks the open tab, and says when its numbers are from', async () => {
    await open('SUPER_ADMIN', { tab: 'products' });

    const tabs = within(screen.getByRole('navigation', { name: 'Overview sections' }));
    expect(tabs.getAllByRole('link')).toHaveLength(10);
    expect(tabs.getByRole('link', { current: 'page' })).toHaveTextContent('Products');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Products');
    expect(screen.getByText(/, updated \d/)).toBeInTheDocument();
  });

  it.each(['SUPER_ADMIN', 'OPS', 'WAREHOUSE', 'MARKETING', 'SUPPORT'] as const)(
    'opens on the charts when %s signs in, and says their numbers are made up',
    async (role) => {
      await open(role);

      const tabs = within(screen.getByRole('navigation', { name: 'Overview sections' }));
      expect(tabs.getAllByRole('link')[0]).toHaveTextContent('At a glance');
      expect(tabs.getByRole('link', { current: 'page' })).toHaveTextContent('At a glance');
      expect(screen.getByRole('note')).toHaveTextContent(
        'Sample data. The numbers on this tab are made up',
      );
      // Nothing on it was read just now, so it may not say so.
      expect(screen.queryByText(/, updated \d/)).not.toBeInTheDocument();
    },
  );

  it('warns of sample data on no other tab', async () => {
    await open('SUPER_ADMIN', { tab: 'sales' });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('keeps every other card when one fails, and offers to try again', async () => {
    vi.mocked(api.getProblems).mockResolvedValue({ ok: false, status: 503 });

    await open('OPS', { tab: 'today' });

    const failed = within(screen.getByRole('region', { name: 'Problems' }));
    expect(failed.getByRole('alert')).toHaveTextContent('Couldn’t load the problems.');
    expect(failed.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin?tab=today',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('14 of 20 booked')).toBeInTheDocument();
  });

  it.each([
    ['sales', 'getSales'],
    ['profit', 'getProfit'],
    ['products', 'getCatalogReport'],
    ['customers', 'getPromotionReport'],
    ['customers', 'getCustomerReport'],
    ['team', 'getStaffReport'],
  ] as const)('reports, on the %s tab, on the period in the address: %s', async (tab, read) => {
    for (const [asked, range, query] of [
      [undefined, '30d', ''],
      ['7d', '7d', '&range=7d'],
      ['forever', '30d', ''],
    ] as const) {
      vi.mocked(api[read]).mockClear();
      await open('SUPER_ADMIN', { tab, ...(asked ? { range: asked } : {}) });

      const address = `/admin?tab=${tab}${query}`;
      expect(api[read]).toHaveBeenCalledWith(range);
      expect(requireStaff).toHaveBeenLastCalledWith(address);
      const picker = within(screen.getByRole('navigation', { name: 'Period' }));
      expect(picker.getByRole('link', { current: true })).toHaveAttribute('href', address);
    }
  });

  it('says what the period is compared with', async () => {
    await open('OPS', { tab: 'sales', range: 'today' });
    expect(
      screen.getByText('Today so far, compared with yesterday up to the same time'),
    ).toBeInTheDocument();
  });

  it.each([
    ['sales', 'Last 7 days, compared with the 7 days before'],
    ['products', 'Last 7 days, compared with the 7 days before'],
    ['profit', 'Last 7 days'],
    ['customers', 'Last 7 days'],
  ])('promises a comparison on the %s tab only when it makes one', async (tab, caption) => {
    await open('SUPER_ADMIN', { tab, range: '7d' });
    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.nextElementSibling).toHaveTextContent(new RegExp(`^${caption}$`));
  });

  it('shows one error for the sales cards, whose retry keeps the period', async () => {
    vi.mocked(api.getSales).mockResolvedValue({ ok: false, status: 503 });

    await open('OPS', { tab: 'sales', range: '90d' });

    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load the sales figures.');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin?tab=sales&range=90d',
    );
  });

  it.each([
    ['getTodayBoard', 'queue', 'Couldn’t load the orders to send.'],
    ['getStockAlerts', 'stock', 'Couldn’t load the stock alerts.'],
    ['getCatalogReport', 'products', 'Couldn’t load the product figures.'],
    ['getPromotionReport', 'customers', 'Couldn’t load the promo codes.'],
    ['getCustomerReport', 'customers', 'Couldn’t load the customer figures.'],
    ['getNewCustomers', 'customers', 'Couldn’t load the newest customers.'],
    ['getProfit', 'profit', 'Couldn’t load the profit estimate.'],
  ] as const)('contains a failure of %s on the %s tab', async (read, tab, message) => {
    vi.mocked(api[read]).mockResolvedValue({ ok: false, status: 503 });

    await open('SUPER_ADMIN', { tab, range: '7d' });

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      `/admin?tab=${tab}&range=7d`,
    );
  });

  it('keeps the period when a card of today is tried again', async () => {
    vi.mocked(api.getProblems).mockResolvedValue({ ok: false, status: 503 });
    await open('OPS', { tab: 'today', range: '7d' });
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin?tab=today&range=7d',
    );
  });

  const ACTOR = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';
  const FILTERED = { tab: 'activity', range: '7d', staff: ACTOR, kind: 'orders', after: 'abc' };

  it('asks for the activity the address names', async () => {
    await open('SUPER_ADMIN', FILTERED);

    expect(api.getActivity).toHaveBeenCalledWith({
      actorId: ACTOR,
      kind: 'orders',
      cursor: 'abc',
    });
    expect(requireStaff).toHaveBeenCalledWith(
      `/admin?tab=activity&range=7d&staff=${ACTOR}&kind=orders&after=abc`,
    );
    expect(screen.getByRole('combobox', { name: 'Staff member' })).toHaveDisplayValue('Karim Ali');
  });

  it('still lists the activity, and its filters, when the team could not be read', async () => {
    vi.mocked(api.getStaffReport).mockResolvedValue({ ok: false, status: 503 });

    await open('SUPER_ADMIN', { tab: 'activity', staff: ACTOR });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const feed = within(screen.getByRole('region', { name: 'Activity' }));
    expect(feed.getByRole('listitem')).toHaveTextContent('Karim Ali confirmed order');
    expect(feed.getByRole('combobox', { name: 'Staff member' })).toHaveDisplayValue(
      'Selected person',
    );
  });

  it('fails card by card when the team could not be read', async () => {
    vi.mocked(api.getStaffReport).mockResolvedValue({ ok: false, status: 503 });

    await open('SUPER_ADMIN', { tab: 'team', range: '7d' });

    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      'Couldn’t load the team.Try again',
      'Couldn’t load the order speed.Try again',
      'Couldn’t load the security counts.Try again',
    ]);
    for (const link of screen.getAllByRole('link', { name: 'Try again' })) {
      expect(link).toHaveAttribute('href', '/admin?tab=team&range=7d');
    }
  });

  it.each([
    [503, `/admin?tab=activity&range=7d&staff=${ACTOR}&kind=orders&after=abc`],
    [400, `/admin?tab=activity&range=7d&staff=${ACTOR}&kind=orders`],
  ])('after a %i for the activity, tries again at %s', async (status, href) => {
    vi.mocked(api.getActivity).mockResolvedValue({ ok: false, status });

    await open('SUPER_ADMIN', FILTERED);

    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load the activity.');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', href);
  });
});
