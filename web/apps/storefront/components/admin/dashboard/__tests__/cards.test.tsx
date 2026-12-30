import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ProblemsCard } from '../ProblemsCard';
import { QueueCard } from '../QueueCard';
import { ReviewsCard } from '../ReviewsCard';
import { SlotsCard } from '../SlotsCard';
import { StockCard } from '../StockCard';
import { NOW, problems, queueItem, slot, stock, stockLine } from './fixtures';

describe('SlotsCard', () => {
  it('says how full a slot is, what is left to send and when ordering closes', () => {
    const { container } = render(<SlotsCard slots={[slot()]} role="OPS" />);

    const row = screen.getByRole('listitem');
    expect(within(row).getByText('Late morning')).toBeInTheDocument();
    expect(within(row).getByText('11 am to 1 pm, Dhaka hub')).toBeInTheDocument();
    expect(within(row).getByText('14 of 20 booked')).toBeInTheDocument();
    expect(within(row).getByText('9 to send')).toBeInTheDocument();
    expect(within(row).getByText('Ordering closes in 45 min')).toBeInTheDocument();
    expect(container.querySelector('[style]')).toHaveStyle({ width: '70%' });
  });

  it('flags a slot about to leave with orders unsent, in words as well as colour', () => {
    render(<SlotsCard slots={[slot({ atRisk: true, open: 1, minutesToCutoff: 0 })]} role="OPS" />);

    expect(screen.getByText('1 order not sent yet')).toBeInTheDocument();
    expect(screen.getByText('Ordering closed')).toBeInTheDocument();
  });

  it('keeps the bar inside its track when overbooked, and draws none without capacity', () => {
    const { container } = render(
      <SlotsCard
        role="OPS"
        slots={[slot({ id: 'a', booked: 25 }), slot({ id: 'b', booked: 0, capacity: 0, open: 0 })]}
      />,
    );

    const [over, none] = container.querySelectorAll('[style]');
    expect(over).toHaveStyle({ width: '100%' });
    expect(none).toHaveStyle({ width: '0%' });
    expect(screen.getByText('Nothing left to send')).toBeInTheDocument();
  });

  it.each(['SUPER_ADMIN', 'OPS'] as const)('opens the slot’s page for %s', (role) => {
    render(<SlotsCard slots={[slot({ id: 's-1' })]} role={role} />);

    expect(screen.getByRole('link', { name: 'Late morning' })).toHaveAttribute(
      'href',
      '/admin/delivery/slots/s-1',
    );
  });

  it('gives the warehouse the slot without a link it would be refused at', () => {
    render(<SlotsCard slots={[slot()]} role="WAREHOUSE" />);

    expect(screen.getByText('Late morning')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('says so when no slot runs today', () => {
    render(<SlotsCard slots={[]} role="OPS" />);
    expect(screen.getByText('No delivery slots run today.')).toBeInTheDocument();
  });
});

describe('QueueCard', () => {
  it('links each order for operations, with where, how much and how old', () => {
    render(<QueueCard queue={{ total: 1, items: [queueItem()] }} role="OPS" now={NOW} />);

    const row = screen.getByRole('link', { name: /BB-20261228-000041/ });
    expect(row).toHaveAttribute('href', '/admin/orders/order-1');
    for (const text of ['Confirmed', 'Late morning', 'Dhanmondi', '3 items', 'Placed 42 min ago']) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(within(row).queryByText('Overdue')).not.toBeInTheDocument();
    expect(screen.getByText('1 order')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View all orders' })).toHaveAttribute(
      'href',
      '/admin/orders',
    );
  });

  it('gives the warehouse the same rows without a single link', () => {
    render(<QueueCard queue={{ total: 1, items: [queueItem()] }} role="WAREHOUSE" now={NOW} />);

    expect(screen.getByText('BB-20261228-000041')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('flags an overdue order, keeps the API’s order, and names a missing slot', () => {
    const items = [
      queueItem({ orderId: 'late', orderNumber: 'BB-LATE', overdue: true, itemCount: 1 }),
      queueItem({ orderId: 'free', orderNumber: 'BB-FREE', slotLabel: null }),
    ];
    render(<QueueCard queue={{ total: 2, items }} role="OPS" now={NOW} />);

    const [late, free] = screen.getAllByRole('listitem');
    expect(late).toHaveTextContent('BB-LATE');
    expect(within(late!).getByText('Overdue')).toBeInTheDocument();
    expect(within(late!).getByText('1 item')).toBeInTheDocument();
    expect(within(free!).getByText('No slot')).toBeInTheDocument();
  });

  it('says how many more there are than it lists', () => {
    render(<QueueCard queue={{ total: 34, items: [queueItem()] }} role="OPS" now={NOW} />);
    expect(screen.getByText('Showing 1 of 34')).toBeInTheDocument();
  });

  it('says so when there is nothing to send', () => {
    render(<QueueCard queue={{ total: 0, items: [] }} role="OPS" now={NOW} />);
    expect(screen.getByText('Nothing to send right now.')).toBeInTheDocument();
  });
});

describe('ProblemsCard', () => {
  it('counts each problem and links to where it is handled', () => {
    render(
      <ProblemsCard
        problems={problems({ unconfirmed: 3, stuckRefunds: 1, failedMessages: 2 })}
        role="OPS"
      />,
    );

    expect(
      screen.getByRole('link', { name: '3 orders not confirmed after 30 minutes' }),
    ).toHaveAttribute('href', '/admin/orders?status=PLACED');
    expect(screen.getByRole('link', { name: '1 refund to check' })).toHaveAttribute(
      'href',
      '/admin/payments?status=PENDING&direction=REFUND&refundProgress=NEEDS_CHECK',
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getAllByRole('listitem')[2]).toHaveTextContent(
      '2 messages not delivered in the last 24 hours',
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('gives support the same line as plain text', () => {
    render(<ProblemsCard problems={problems({ dispatchedTooLong: 1 })} role="SUPPORT" />);

    expect(screen.getByRole('listitem')).toHaveTextContent(
      '1 order out for delivery for over 6 hours',
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('says all clear when every count is zero', () => {
    render(<ProblemsCard problems={problems()} role="OPS" />);
    expect(screen.getByText('All clear.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});

describe('StockCard', () => {
  const full = stock({
    outOfStock: {
      total: 12,
      items: [
        { ...stockLine, available: 0 },
        { ...stockLine, variant: '1kg', available: -2 },
      ],
    },
    low: { total: 1, items: [{ ...stockLine, available: 4 }] },
    expiring: {
      total: 3,
      items: [
        { ...stockLine, quantity: 6, expiresAt: '2026-12-26T04:00:00.000Z', urgent: true },
        { ...stockLine, quantity: 1, expiresAt: '2026-12-30T04:00:00.000Z', urgent: true },
        { ...stockLine, quantity: 9, expiresAt: '2027-01-02T04:00:00.000Z', urgent: false },
      ],
    },
  });

  it('lists what is out, low and expiring, each leading to the product’s stock', () => {
    render(<StockCard stock={full} now={NOW} />);

    const out = within(screen.getByRole('list', { name: 'Out of stock 12' }));
    expect(out.getByText('0 left')).toBeInTheDocument();
    expect(out.getByText('2 short')).toBeInTheDocument();
    expect(screen.getByText('Showing 2 of 12')).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Low 1' })).getByText('4 left'),
    ).toBeInTheDocument();

    const expiring = within(screen.getByRole('list', { name: 'Expiring within 7 days 3' }));
    expect(expiring.getByText('Expired 26 Dec')).toBeInTheDocument();
    expect(expiring.getByText('Expires 30 Dec')).toBeInTheDocument();
    expect(expiring.getByText('Expires 2 Jan')).toBeInTheDocument();
    expect(expiring.getByText('1 unit')).toBeInTheDocument();

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(6);
    expect(links[0]).toHaveAttribute('href', '/admin/stock/p-ajwa');
    expect(links[0]).toHaveTextContent('Ajwa Dates, 500g');
  });

  it('says what each empty list means, and what counts as low', () => {
    render(<StockCard stock={stock()} now={NOW} />);

    expect(screen.getByText('Nothing is out of stock.')).toBeInTheDocument();
    expect(screen.getByText('Nothing is running low.')).toBeInTheDocument();
    expect(screen.getByText('Nothing expires in the next 7 days.')).toBeInTheDocument();
    expect(
      screen.getByText('Low means 5 or fewer left, unless the hub has its own level.'),
    ).toBeInTheDocument();
  });
});

describe('ReviewsCard', () => {
  it('opens the queue, saying how many wait and how old the oldest is', () => {
    render(
      <ReviewsCard
        reviews={{ waiting: 4, oldestCreatedAt: '2026-12-26T04:00:00.000Z' }}
        now={NOW}
      />,
    );

    const link = screen.getByRole('link', { name: /4 reviews to decide/ });
    expect(link).toHaveAttribute('href', '/admin/reviews');
    expect(link).toHaveTextContent('Oldest written 2 d ago');
  });

  it('says so when none wait', () => {
    render(<ReviewsCard reviews={{ waiting: 0, oldestCreatedAt: null }} now={NOW} />);
    expect(screen.getByText('No reviews are waiting.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
