import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { OrderPage } from '../../../../lib/admin/orders/api';
import { renderWithIntl } from '../../../../test/intl';
import { OrdersView } from '../OrdersView';
import { staffOrder } from './fixtures';

const page = (items = [staffOrder()], meta: Partial<OrderPage['meta']> = {}) => ({
  ok: true as const,
  data: {
    items,
    meta: {
      page: 1,
      limit: 20,
      totalItems: items.length,
      totalPages: 1,
      hasNextPage: false,
      ...meta,
    },
  },
});

describe('OrdersView', () => {
  it('lists each order with its number, date, customer, place, total, method and status', () => {
    renderWithIntl(<OrdersView query={{ page: 1 }} result={page()} />);

    const row = screen.getByRole('link', { name: /BB-20261208-000042/ });
    expect(row).toHaveAttribute('href', '/admin/orders/order-1');
    expect(within(row).getByText('Placed 8 Dec 2026')).toBeInTheDocument();
    expect(within(row).getByText('Rahim Uddin')).toBeInTheDocument();
    expect(within(row).getByText('Banani')).toBeInTheDocument();
    expect(within(row).getByText('৳2,560.00')).toBeInTheDocument();
    expect(within(row).getByText('Cash on delivery')).toBeInTheDocument();
    expect(within(row).getByText('Placed')).toBeInTheDocument();
    expect(screen.getByText('1 order')).toBeInTheDocument();
  });

  it('searches by a plain GET form that keeps the status filter', () => {
    const { container } = renderWithIntl(
      <OrdersView query={{ page: 1, status: 'PICKING', search: 'Rahim' }} result={page()} />,
    );

    const search = screen.getByRole('searchbox', { name: 'Search orders' });
    expect(search).toHaveValue('Rahim');
    expect(search).toHaveAccessibleDescription('Order number, customer name or phone');
    const form = search.closest('form')!;
    expect(form).toHaveAttribute('action', '/admin/orders');
    expect(form).toHaveAttribute('method', 'get');
    expect(container.querySelector('input[name="status"]')).toHaveValue('PICKING');
    expect(screen.getByRole('link', { name: 'Clear' })).toHaveAttribute(
      'href',
      '/admin/orders?status=PICKING',
    );
  });

  it('filters by status with links that keep the search, the current one marked', () => {
    renderWithIntl(
      <OrdersView query={{ page: 1, status: 'PICKING', search: 'Rahim' }} result={page()} />,
    );

    const filter = screen.getByRole('navigation', { name: 'Filter by status' });
    expect(within(filter).getByRole('link', { name: 'Picking' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(filter).getByRole('link', { name: 'All' })).toHaveAttribute(
      'href',
      '/admin/orders?search=Rahim',
    );
    expect(within(filter).getByRole('link', { name: 'Out for delivery' })).toHaveAttribute(
      'href',
      '/admin/orders?status=DISPATCHED&search=Rahim',
    );
  });

  it('marks an order whose payment is to be checked, and only that one', () => {
    renderWithIntl(
      <OrdersView
        query={{ page: 1 }}
        result={page([
          staffOrder({ id: 'held', orderNumber: 'BB-1', status: 'CONFIRMED', paymentHeld: true }),
          staffOrder({ id: 'other', orderNumber: 'BB-2', status: 'CONFIRMED' }),
        ])}
      />,
    );

    expect(screen.getByRole('link', { name: /BB-1/ })).toHaveTextContent('Payment to check');
    expect(screen.getByRole('link', { name: /BB-2/ })).not.toHaveTextContent('Payment to check');
  });

  it('filters by payments to check, instead of a status and beside the search', () => {
    const { container } = renderWithIntl(
      <OrdersView query={{ page: 1, paymentHeld: true, search: 'Rahim' }} result={page([])} />,
    );

    const filter = screen.getByRole('navigation', { name: 'Filter by status' });
    expect(within(filter).getByRole('link', { current: 'page' })).toHaveTextContent(
      'Payment to check',
    );
    expect(within(filter).getByRole('link', { name: 'Confirmed' })).toHaveAttribute(
      'href',
      '/admin/orders?status=CONFIRMED&search=Rahim',
    );
    expect(container.querySelector('input[name="paymentHeld"]')).toHaveValue('true');
    expect(screen.getByRole('link', { name: 'Clear' })).toHaveAttribute(
      'href',
      '/admin/orders?paymentHeld=true',
    );
    expect(screen.getByText('No orders match.')).toBeInTheDocument();
  });

  it('pages through with the filters kept', () => {
    renderWithIntl(
      <OrdersView
        query={{ page: 2, status: 'PLACED' }}
        result={page([staffOrder()], { totalPages: 3, hasNextPage: true, totalItems: 45 })}
      />,
    );

    expect(screen.getByText('Page 2 of 3', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Previous page' })).toHaveAttribute(
      'href',
      '/admin/orders?status=PLACED',
    );
    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/orders?status=PLACED&page=3',
    );
  });

  it('tells an empty shop from a search that matched nothing', () => {
    const { unmount } = renderWithIntl(<OrdersView query={{ page: 1 }} result={page([])} />);
    expect(screen.getByText('No orders yet.')).toBeInTheDocument();
    unmount();

    renderWithIntl(<OrdersView query={{ page: 1, search: 'zzz' }} result={page([])} />);
    expect(screen.getByText('No orders match.')).toBeInTheDocument();
  });

  it('shows an error with a retry when the list cannot be loaded', () => {
    renderWithIntl(
      <OrdersView query={{ page: 1, status: 'PLACED' }} result={{ ok: false, status: 503 }} />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Orders could not be loaded just now.');
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/admin/orders?status=PLACED',
    );
  });

  it('marks the orders whose customer has to be called first, and no others', () => {
    renderWithIntl(
      <OrdersView
        query={{ page: 1 }}
        result={page([
          staffOrder({ id: 'a', orderNumber: 'BB-A', isGuest: true }),
          staffOrder({ id: 'b', orderNumber: 'BB-B', isGuest: true, status: 'CONFIRMED' }),
          staffOrder({ id: 'c', orderNumber: 'BB-C' }),
        ])}
      />,
    );
    const pills = ['BB-A', 'BB-B', 'BB-C'].map(
      (number) =>
        within(screen.getByRole('link', { name: new RegExp(number) })).queryAllByText('Call first')
          .length,
    );
    expect(pills).toEqual([1, 0, 0]);
  });
});
