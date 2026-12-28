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
const PEOPLE_CARDS = ['Promo codes', 'Who is ordering'];
const TEAM_CARDS = ['Team now', 'Order speed', 'Security, last 7 days', 'Activity'];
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
      [
        'Delivery slots',
        'Problems',
        'Reviews waiting',
        'Ship first',
        'Stock',
        ...SALES_CARDS,
        ...CATALOG_CARDS,
        'Promo codes',
        'Profit estimate',
        'Who is ordering',
        'Newest customers',
        ...TEAM_CARDS,
      ],
    ],
    ['OPS', ['Delivery slots', 'Problems', 'Ship first', ...SALES_CARDS]],
    ['WAREHOUSE', ['Delivery slots', 'Picking list', 'Stock']],
    ['MARKETING', ['Reviews waiting', ...SALES_CARDS, ...CATALOG_CARDS, ...PEOPLE_CARDS]],
    ['SUPPORT', ['Problems', 'Newest customers']],
  ] as const)('shows %s only its own cards', async (role, titles) => {
    await open(role);
    expect(cardTitles()).toEqual(titles);
  });

  it.each([
    [
      'OPS',
      [
        'getCatalogReport',
        'getPromotionReport',
        'getCustomerReport',
        'getProfit',
        'getNewCustomers',
      ],
    ],
    ['WAREHOUSE', ['getProblems', 'getWaitingReviews', 'getSales', 'getProfit', 'getNewCustomers']],
    [
      'MARKETING',
      ['getTodayBoard', 'getProblems', 'getStockAlerts', 'getProfit', 'getNewCustomers'],
    ],
    [
      'SUPPORT',
      [
        'getTodayBoard',
        'getStockAlerts',
        'getWaitingReviews',
        'getSales',
        'getCatalogReport',
        'getPromotionReport',
        'getCustomerReport',
        'getProfit',
      ],
    ],
  ] as const)('never asks for what %s may not see', async (role, unasked) => {
    await open(role);
    for (const read of [...unasked, 'getStaffReport', 'getActivity'] as const) {
      expect(api[read]).not.toHaveBeenCalled();
    }
  });

  it('keeps every other card when one fails, and offers to try again', async () => {
    vi.mocked(api.getProblems).mockResolvedValue({ ok: false, status: 503 });

    await open('OPS');

    const failed = within(screen.getByRole('region', { name: 'Problems' }));
    expect(failed.getByRole('alert')).toHaveTextContent('Couldn’t load the problems.');
    expect(failed.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', '/admin');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('BB-20261228-000041')).toBeInTheDocument();
    expect(screen.getByText('14 of 20 booked')).toBeInTheDocument();
  });

  it.each([
    [{}, '30d', '/admin'],
    [{ range: '7d' }, '7d', '/admin?range=7d'],
    [{ range: 'forever' }, '30d', '/admin'],
  ] as const)('reports on the period in the address, %o', async (params, range, address) => {
    await open('MARKETING', params);

    for (const read of [
      api.getSales,
      api.getCatalogReport,
      api.getPromotionReport,
      api.getCustomerReport,
    ]) {
      expect(read).toHaveBeenCalledWith(range);
    }
    expect(requireStaff).toHaveBeenCalledWith(address);
    const picker = within(screen.getByRole('navigation', { name: 'Period' }));
    expect(picker.getByRole('link', { current: true })).toHaveAttribute('href', address);
  });

  it('estimates the profit of the period chosen', async () => {
    await open('SUPER_ADMIN', { range: '90d' });
    expect(api.getProfit).toHaveBeenCalledWith('90d');
  });

  it('says what the period is compared with', async () => {
    await open('OPS', { range: 'today' });
    expect(
      screen.getByText('Today so far, compared with yesterday up to the same time'),
    ).toBeInTheDocument();
  });

  it('shows one error for the sales cards, whose retry keeps the period', async () => {
    vi.mocked(api.getSales).mockResolvedValue({ ok: false, status: 503 });

    await open('OPS', { range: '90d' });

    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load the sales figures.');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin?range=90d',
    );
    expect(screen.getByText('14 of 20 booked')).toBeInTheDocument();
  });

  it.each([
    ['getCatalogReport', 'Couldn’t load the product figures.', 'Best sellers'],
    ['getPromotionReport', 'Couldn’t load the promo codes.', null],
    ['getCustomerReport', 'Couldn’t load the customer figures.', null],
    ['getProfit', 'Couldn’t load the profit estimate.', null],
    ['getNewCustomers', 'Couldn’t load the newest customers.', null],
  ] as const)('contains a failure of %s', async (read, message, missing) => {
    vi.mocked(api[read]).mockResolvedValue({ ok: false, status: 503 });

    await open('SUPER_ADMIN', { range: '7d' });

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin?range=7d',
    );
    expect(cardTitles()).toContain('Sales by day');
    if (missing) {
      expect(cardTitles()).not.toContain(missing);
    }
  });

  it('keeps the period when a card of today is tried again', async () => {
    vi.mocked(api.getProblems).mockResolvedValue({ ok: false, status: 503 });
    await open('OPS', { range: '7d' });
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin?range=7d',
    );
  });

  const ACTOR = '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11';
  const FILTERED = { range: '7d', staff: ACTOR, kind: 'orders', after: 'abc' };

  it('asks for the activity the address names, and for speed over its period', async () => {
    await open('SUPER_ADMIN', FILTERED);

    expect(api.getStaffReport).toHaveBeenCalledWith('7d');
    expect(api.getActivity).toHaveBeenCalledWith({
      actorId: ACTOR,
      kind: 'orders',
      cursor: 'abc',
    });
    expect(requireStaff).toHaveBeenCalledWith(
      `/admin?range=7d&staff=${ACTOR}&kind=orders&after=abc`,
    );
    expect(screen.getByRole('combobox', { name: 'Staff member' })).toHaveDisplayValue('Karim Ali');
  });

  it('keeps the activity shown when the period changes or a card is tried again', async () => {
    vi.mocked(api.getSales).mockResolvedValue({ ok: false, status: 503 });
    vi.mocked(api.getProfit).mockResolvedValue({ ok: false, status: 503 });

    await open('SUPER_ADMIN', FILTERED);

    const query = `staff=${ACTOR}&kind=orders&after=abc`;
    expect(screen.getByRole('link', { name: '90 days' })).toHaveAttribute(
      'href',
      `/admin?range=90d&${query}`,
    );
    for (const link of screen.getAllByRole('link', { name: 'Try again' })) {
      expect(link).toHaveAttribute('href', `/admin?range=7d&${query}`);
    }
  });

  it('still lists the activity, and its filters, when the team could not be read', async () => {
    vi.mocked(api.getStaffReport).mockResolvedValue({ ok: false, status: 503 });

    await open('SUPER_ADMIN', { staff: ACTOR });

    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      'Couldn’t load the team.Try again',
      'Couldn’t load the order speed.Try again',
      'Couldn’t load the security counts.Try again',
    ]);
    const feed = within(screen.getByRole('region', { name: 'Activity' }));
    expect(feed.getByRole('listitem')).toHaveTextContent('Karim Ali confirmed order');
    expect(feed.getByRole('combobox', { name: 'Staff member' })).toHaveDisplayValue(
      'Selected person',
    );
  });

  it.each([
    [503, `/admin?range=7d&staff=${ACTOR}&kind=orders&after=abc`],
    [400, `/admin?range=7d&staff=${ACTOR}&kind=orders`],
  ])('after a %i for the activity, tries again at %s', async (status, href) => {
    vi.mocked(api.getActivity).mockResolvedValue({ ok: false, status });

    await open('SUPER_ADMIN', FILTERED);

    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load the activity.');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', href);
  });
});
