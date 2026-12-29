import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { StockView } from '../StockView';
import { hub, line, paged } from './fixtures';

const HUB = '0b9c1f2e-3a4d-4e5f-8a6b-7c8d9e0f1a2b';
const HUBS = [
  hub({ id: HUB }),
  hub({ id: 'h2', code: 'DHK-OLD', nameEn: 'Old Town Hub', isActive: false }),
];
const show = (over: Partial<Parameters<typeof StockView>[0]> = {}) =>
  renderWithIntl(<StockView query={{ page: 1 }} result={paged([line()])} hubs={HUBS} {...over} />);
const row = () => screen.getByRole('link', { name: /Ajwa Dates/ });

describe('a line', () => {
  it('names the pack, SKU and hub, counts what can be sold, and opens the product', () => {
    show();

    expect(row()).toHaveAttribute('href', '/admin/stock/p1');
    expect(row()).toHaveTextContent('500g pack · AJW-500');
    expect(within(row()).getByText('Gulshan Hub')).toBeInTheDocument();
    expect(within(row()).getByText('1,240 to sell')).toBeInTheDocument();
    expect(within(row()).queryByText(/on the shelf|Expires|^Out$|^Low$|Not on sale/)).toBeNull();
    expect(screen.getByText('1 line')).toBeInTheDocument();
  });

  it('explains why fewer can be sold than are there', () => {
    show({
      result: paged([
        line({
          quantityOnHand: 20,
          quantityReserved: 3,
          quantityExpired: 5,
          quantityAvailable: 12,
          nextExpiryAt: '2026-12-27T17:59:59.000Z',
        }),
      ]),
    });

    expect(within(row()).getByText('12 to sell')).toBeInTheDocument();
    expect(within(row()).getByText('20 on the shelf, 3 reserved, 5 expired')).toBeInTheDocument();
    expect(within(row()).getByText('Expired 27 Dec 2026')).toBeInTheDocument();
  });

  it('leaves out a count that is zero, and dates an expiry still to come in Dhaka', () => {
    show({
      result: paged([
        line({
          quantityOnHand: 9,
          quantityReserved: 2,
          quantityAvailable: 7,
          nextExpiryAt: '2026-12-30T18:30:00.000Z',
        }),
      ]),
    });

    expect(within(row()).getByText('9 on the shelf, 2 reserved')).toBeInTheDocument();
    expect(within(row()).getByText('Expires 31 Dec 2026')).toBeInTheDocument();
  });

  it.each([
    [{ quantityAvailable: 0 }, 'Out'],
    [{ quantityAvailable: 3, isLow: true }, 'Low'],
    [{ quantityAvailable: 0, isOnSale: false }, 'Not on sale'],
  ])('marks %j as %s and nothing else', (over, label) => {
    show({ result: paged([line(over)]) });

    expect(['Out', 'Low', 'Not on sale'].filter((text) => within(row()).queryByText(text))).toEqual(
      [label],
    );
  });

  it('keeps the same pack at two hubs apart', () => {
    show({
      result: paged([line(), line({ warehouseId: 'h2', warehouseNameEn: 'Uttara Hub' })]),
    });

    expect(screen.getAllByRole('link', { name: /Ajwa Dates/ })).toHaveLength(2);
    expect(screen.getByText('2 lines')).toBeInTheDocument();
  });
});

describe('a line at a closed hub', () => {
  it('says the hub is closed, and only that one', () => {
    show({
      result: paged([
        line({ warehouseId: HUB }),
        line({ warehouseId: 'h2', warehouseNameEn: 'Old Town Hub' }),
      ]),
    });

    const [open, closed] = screen.getAllByRole('link', { name: /Ajwa Dates/ });
    expect(within(open!).getByText('Gulshan Hub')).toBeInTheDocument();
    expect(within(closed!).getByText('Old Town Hub (closed)')).toBeInTheDocument();
  });
});

it('opens the delivery form', () => {
  show({ result: { ok: false, status: 503 } });

  expect(screen.getByRole('link', { name: 'Receive delivery' })).toHaveAttribute(
    'href',
    '/admin/stock/receive',
  );
});

describe('search and filters', () => {
  it('searches by a plain GET form that keeps the filter', () => {
    const { container } = show({
      query: { page: 2, show: 'low', hub: HUB, search: 'ajwa' },
    });

    const form = screen.getByRole('search');
    expect(form).toHaveAttribute('action', '/admin/stock');
    expect(form).toHaveAttribute('method', 'get');
    expect(screen.getByLabelText('Search stock')).toHaveValue('ajwa');
    expect(screen.getByLabelText('Search stock')).toHaveAttribute('name', 'search');
    expect(screen.getByLabelText('Hub')).toHaveValue(HUB);
    expect(screen.getByLabelText('Hub')).toHaveAttribute('name', 'hub');
    expect(container.querySelector('input[type=hidden][name=show]')).toHaveValue('low');
  });

  it('offers every hub and says which are closed', () => {
    const { container } = show();

    expect(
      within(screen.getByLabelText('Hub'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['All hubs', 'Gulshan Hub', 'Old Town Hub (closed)']);
    expect(container.querySelector('input[name=show]')).toBeNull();
  });

  it('filters by links that keep the search and hub and go back to page 1', () => {
    show({ query: { page: 3, show: 'low', hub: HUB, search: 'ajwa' } });

    const links = within(screen.getByRole('navigation', { name: 'Show stock' })).getAllByRole(
      'link',
    );
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['All', `/admin/stock?hub=${HUB}&search=ajwa`],
      ['Out of stock', `/admin/stock?show=out&hub=${HUB}&search=ajwa`],
      ['Running low', `/admin/stock?show=low&hub=${HUB}&search=ajwa`],
      ['Expiring in 7 days', `/admin/stock?show=expiring&hub=${HUB}&search=ajwa`],
    ]);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([
      null,
      null,
      'page',
      null,
    ]);
  });

  it.each([
    ['out', 'Only packs on sale, in open hubs.'],
    [
      'low',
      'Only packs on sale, in open hubs. Low means 5 or fewer left, unless the hub has its own level.',
    ],
    ['expiring', 'First to expire first. Stock that has already expired is included.'],
  ] as const)('says what the %s filter covers', (filter, hint) => {
    show({ query: { page: 1, show: filter } });

    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  it('pages with links that keep the filters', () => {
    show({
      query: { page: 2, show: 'out' },
      result: paged([line()], { page: 2, totalItems: 41, totalPages: 3, hasNextPage: true }),
    });

    const nav = within(screen.getByRole('navigation', { name: 'Page 2 of 3' }));
    expect(nav.getByRole('link', { name: 'Previous page' })).toHaveAttribute(
      'href',
      '/admin/stock?show=out',
    );
    expect(nav.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/stock?show=out&page=3',
    );
  });
});

describe('an empty list', () => {
  it.each([
    [{}, 'No stock yet. A pack appears here after its first delivery.'],
    [{ show: 'out' }, 'Nothing on sale is out of stock.'],
    [{ show: 'low' }, 'Nothing on sale is running low.'],
    [{ show: 'expiring' }, 'Nothing expires in the next 7 days.'],
    [{ search: 'x' }, 'No stock matches.'],
    [{ hub: HUB }, 'No stock matches.'],
    [{ show: 'out', hub: HUB }, 'No stock matches.'],
  ] as const)('with %j says %s', (filter, message) => {
    show({ query: { page: 1, ...filter }, result: paged([]) });

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to the first page' })).toBeNull();
  });

  it('leads back to page 1 from a page past the end', () => {
    show({
      query: { page: 9, show: 'low' },
      result: paged([], { page: 9, totalItems: 3, totalPages: 1 }),
    });

    expect(screen.getByText('There is nothing on this page.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing on sale is running low.')).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/admin/stock?show=low',
    );
  });

  it('shows an alert with a retry link, and no count, when stock cannot be loaded', () => {
    show({ query: { page: 2, show: 'out' }, result: { ok: false, status: 503 } });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Stock could not be loaded just now.');
    expect(within(alert).getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/stock?show=out&page=2',
    );
    expect(screen.queryByText(/^\d+ lines?$/)).toBeNull();
  });
});
