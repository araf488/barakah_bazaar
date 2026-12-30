import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Sales } from '../../../../lib/admin/dashboard/api';
import { metric, sales, salesWithoutMoney } from './fixtures';

vi.mock('../../../../lib/admin/dashboard/api', () => ({ getSales: vi.fn() }));

const { SalesCards } = await import('../BusinessSections');

const hoursWith = (counts: Record<number, number>) =>
  Array.from({ length: 24 }, (_, hour) => counts[hour] ?? 0);
const EMPTY: Partial<Sales> = {
  orders: metric(0, 0, null),
  cancellationRate: metric(0, 0, null),
  salesPoysha: metric(0, 0, null),
  averageOrderPoysha: metric(0, 0, null),
  newCustomers: metric(0, 0, null),
  trend: [
    {
      key: '2026-12-28',
      previousKey: '2026-11-28',
      orders: 0,
      previousOrders: 0,
      salesPoysha: 0,
      previousSalesPoysha: 0,
    },
  ],
  payments: [
    { method: 'CASH_ON_DELIVERY', orders: 0, salesPoysha: 0 },
    { method: 'SSLCOMMERZ', orders: 0, salesPoysha: 0 },
  ],
  hours: hoursWith({}),
  areas: [],
};

const draw = (data: Sales) => render(<SalesCards sales={data} />);
const card = (name: string) => within(screen.getByRole('region', { name }));
/** What a figure says, its label left out: "৳12,300 Up 25% from ৳9,840". */
const figure = (label: string) => {
  const cell = card('Key figures').getByText(label).parentElement!;
  return [...cell.querySelectorAll('dd')].map((part) => part.textContent).join(' | ');
};

describe('the key figures', () => {
  it('sets each against the period before', () => {
    draw(sales());

    expect(figure('Sales')).toBe('৳12,300 | Up 25% from ৳9,840');
    expect(figure('Orders')).toBe('6 | Down 25% from 8');
    expect(figure('Average order')).toBe('৳2,050 | Up 66.7% from ৳1,230');
    expect(figure('New customers')).toBe('3 | Same as before');
  });

  it('colours a rise as good and a fall as bad', () => {
    draw(sales());

    expect(card('Key figures').getByText('25%', { selector: '.text-red-800' })).toBeInTheDocument();
    expect(
      card('Key figures').getByText('25%', { selector: '.text-brand-light' }),
    ).toBeInTheDocument();
  });

  it('gives the cancellation rate beside the rate before, not a percentage of a percentage', () => {
    draw(sales());
    expect(figure('Cancellation rate')).toBe('14.3% | from 11.1%');
  });

  it('claims no change when there is nothing before', () => {
    draw(
      sales({
        orders: metric(6, 0, null),
        salesPoysha: metric(1_230_000, 0, null),
        averageOrderPoysha: metric(205_000, 0, null),
        cancellationRate: metric(0, 0, null),
      }),
    );

    expect(figure('Sales')).toBe('৳12,300 | None before');
    expect(figure('Average order')).toBe('৳2,050 | No orders before');
    expect(figure('Cancellation rate')).toBe('0% | No orders before');
  });

  it('shows no average, rather than ৳0, when the period has no orders', () => {
    draw(
      sales({
        orders: metric(0, 8, -100),
        averageOrderPoysha: metric(0, 123_000, -100),
        cancellationRate: metric(0, 11.1, -100),
      }),
    );

    expect(figure('Average order')).toBe('No orders | from ৳1,230');
    expect(figure('Cancellation rate')).toBe('No orders | from 11.1%');
  });

  it('still shows the rate when every order was cancelled', () => {
    draw(sales({ orders: metric(0, 0, null), cancellationRate: metric(100, 0, null) }));
    expect(figure('Cancellation rate')).toBe('100% | No orders before');
  });
});

describe('the trend', () => {
  it('plots sales, and says today is not over', () => {
    draw(sales());

    const trend = card('Sales by day');
    expect(trend.getByText('28 Dec so far: ৳8,000')).toBeInTheDocument();
    expect(trend.getByText('28 Nov: ৳5,000')).toBeInTheDocument();
    expect(trend.getByText('Last 30 days')).toBeInTheDocument();
  });

  it('lists every step in the table, exact to the poysha', () => {
    draw(sales());

    const rows = [...document.querySelectorAll('table')[0]!.querySelectorAll('tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent),
    );
    expect(rows).toEqual([
      [
        'Day',
        'Sales',
        'Orders',
        'Compared with',
        'Sales, 30 days before',
        'Orders, 30 days before',
      ],
      ['27 Dec', '৳4,300.00', '2', '27 Nov', '৳4,840.00', '4'],
      ['28 Dec so far', '৳8,000.00', '4', '28 Nov', '৳5,000.00', '4'],
    ]);
  });

  it('reads by the hour within one day, and leaves out the hour chart that would repeat it', () => {
    draw(
      sales({
        period: { ...sales().period, range: 'today', bucket: 'hour' },
        trend: [
          { key: '00', previousKey: '00', orders: 1, previousOrders: 0, salesPoysha: 50_000 },
          { key: '13', previousKey: '13', orders: 2, previousOrders: 3, salesPoysha: 90_000 },
        ],
      }),
    );

    const trend = card('Sales by hour');
    expect(trend.getByText('12 am: ৳500')).toBeInTheDocument();
    expect(trend.getByText('1 pm so far: ৳900')).toBeInTheDocument();
    expect(trend.getByText('Yesterday, 1 pm: ৳0')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Orders by hour of the day' })).toBeNull();
  });
});

describe('payment methods', () => {
  it('gives each its share, its orders and its sales', () => {
    draw(sales());

    const [cash, online] = card('Payment methods').getAllByRole('listitem');
    expect(cash).toHaveTextContent('Cash on delivery83.3%5 orders, ৳10,300');
    expect(online).toHaveTextContent('SSLCommerz16.7%1 order, ৳2,000');
  });

  it('keeps each colour to its method, no two the same, when cash is not used', () => {
    draw(
      sales({
        payments: [
          { method: 'CASH_ON_DELIVERY', orders: 0, salesPoysha: 0 },
          { method: 'SSLCOMMERZ', orders: 2, salesPoysha: 1 },
          { method: 'BKASH', orders: 1, salesPoysha: 1 },
        ],
      }),
    );
    const parts = document.querySelectorAll('[data-mark="part"]');
    expect(parts).toHaveLength(2);
    expect(parts[0]).toHaveClass('bg-chart-gold');
    expect(parts[1]).toHaveClass('bg-chart-plum');
  });
});

describe('the hours', () => {
  it('names the busiest one', () => {
    draw(sales());
    expect(
      card('Orders by hour of the day').getByText('Busiest from 6 pm to 7 pm'),
    ).toBeInTheDocument();
  });

  it('names none when two are level', () => {
    draw(sales({ hours: hoursWith({ 9: 3, 23: 3 }) }));
    expect(screen.queryByText(/^Busiest from/)).toBeNull();
  });

  it('ends the last hour of the day at midnight', () => {
    draw(sales({ hours: hoursWith({ 23: 3 }) }));
    expect(screen.getByText('Busiest from 11 pm to 12 am')).toBeInTheDocument();
  });
});

it('lists the areas with their district', () => {
  draw(sales());
  const areas = card('Busiest areas')
    .getAllByRole('listitem')
    .map((row) => row.textContent);
  expect(areas).toEqual(['Dhanmondi, Dhaka4', 'Tongi, Gazipur2']);
});

describe('for operations', () => {
  it('shows orders and the cancellation rate, and no money anywhere', () => {
    const { container } = draw(salesWithoutMoney());

    const labels = [...container.querySelectorAll('dt')].map((label) => label.textContent);
    expect(labels).toEqual(['Orders', 'Cancellation rate']);
    expect(card('Orders by day').getByText('28 Dec so far: 4')).toBeInTheDocument();
    expect(container.textContent).not.toContain('৳');
    expect(container.textContent).not.toContain('Sales');
  });
});

describe('a period with no orders', () => {
  it('still draws the trend when the period before had some', () => {
    const [today] = EMPTY.trend!;
    draw(
      sales({ ...EMPTY, trend: [{ ...today!, previousOrders: 2, previousSalesPoysha: 50_000 }] }),
    );

    const trend = card('Sales by day');
    expect(trend.getByText('No orders in the last 30 days.')).toBeInTheDocument();
    expect(trend.getByText('28 Nov: ৳500')).toBeInTheDocument();
  });

  it('says so in every card and draws nothing broken', () => {
    const { container } = draw(sales(EMPTY));

    expect(screen.getAllByText('No orders in the last 30 days.')).toHaveLength(4);
    expect(figure('Sales')).toBe('৳0 | None before');
    expect(figure('Average order')).toBe('No orders | No orders before');
    expect(container.querySelector('svg[preserveAspectRatio]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
  });
});
