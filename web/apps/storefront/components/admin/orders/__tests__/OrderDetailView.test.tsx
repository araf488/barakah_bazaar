import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { OrderPaymentSummary } from '../../../../lib/admin/payments/api';
import { renderWithIntl } from '../../../../test/intl';
import { staffOrder } from './fixtures';

vi.mock('../../../../lib/admin/orders/actions', () => ({ transitionOrderAction: vi.fn() }));
vi.mock('../../../../lib/admin/payments/actions', () => ({
  approvePaymentAction: vi.fn(),
  collectCashAction: vi.fn(),
  refundOrderAction: vi.fn(),
}));

const { OrderDetailView } = await import('../OrderDetailView');

const summary = (overrides: Partial<OrderPaymentSummary> = {}) => ({
  ok: true as const,
  data: {
    orderId: 'order-1',
    totalPoysha: 256000,
    capturedPoysha: 0,
    refundedPoysha: 0,
    outstandingPoysha: 256000,
    transactions: [],
    ...overrides,
  },
});

const charge = {
  id: 't1',
  orderId: 'order-1',
  method: 'CASH_ON_DELIVERY' as const,
  direction: 'CHARGE' as const,
  status: 'CAPTURED' as const,
  amountPoysha: 256000,
  gatewayReference: null,
  gatewayTransactionId: null,
  failureReason: null,
  refundProgress: null,
  capturedAt: '2026-12-08T10:00:00.000Z',
  createdAt: '2026-12-08T10:00:00.000Z',
};

describe('OrderDetailView', () => {
  it('heads the page with the order number, status and date, and leads back to the list', () => {
    renderWithIntl(<OrderDetailView order={staffOrder()} payments={summary()} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'BB-20261208-000042' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Placed 8 Dec 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All orders' })).toHaveAttribute(
      'href',
      '/admin/orders',
    );
  });

  it('lists the items with their totals', () => {
    renderWithIntl(
      <OrderDetailView
        order={staffOrder({ discountPoysha: 5000, totalPoysha: 251000 })}
        payments={summary()}
      />,
    );

    const items = screen.getByRole('region', { name: 'Items' });
    expect(within(items).getByText('Ajwa Dates')).toBeInTheDocument();
    expect(within(items).getAllByRole('listitem')[0]).toHaveTextContent('500g · AJWA-500 · Qty 2');
    expect(within(items).getByText('−৳50.00')).toBeInTheDocument();
    expect(within(items).getByText('৳2,510.00')).toBeInTheDocument();
  });

  it('shows where it goes with a tap-to-call number and the customer’s note', () => {
    renderWithIntl(
      <OrderDetailView order={staffOrder({ customerNote: 'Ring twice' })} payments={summary()} />,
    );

    const deliver = screen.getByRole('region', { name: 'Deliver to' });
    expect(within(deliver).getByRole('link', { name: /\+8801712345678/ })).toHaveAttribute(
      'href',
      'tel:+8801712345678',
    );
    expect(
      within(deliver).getByText('House 12, Road 4, Banani, Gulshan, Dhaka 1213, Dhaka'),
    ).toBeInTheDocument();
    expect(within(deliver).getByText('Ring twice')).toBeInTheDocument();
  });

  it('shows the history with every note, staff notes included', () => {
    renderWithIntl(
      <OrderDetailView
        order={staffOrder({
          status: 'CONFIRMED',
          events: [
            {
              fromStatus: null,
              toStatus: 'PLACED',
              note: null,
              createdAt: '2026-12-08T04:00:00.000Z',
            },
            {
              fromStatus: 'PLACED',
              toStatus: 'CONFIRMED',
              note: 'Called, confirmed by phone',
              createdAt: '2026-12-08T05:00:00.000Z',
            },
          ],
        })}
        payments={summary()}
      />,
    );

    const history = screen.getByRole('region', { name: 'History' });
    expect(within(history).getAllByRole('listitem')).toHaveLength(2);
    expect(within(history).getByText('Called, confirmed by phone')).toBeInTheDocument();
  });

  it('shows the money and the transactions', () => {
    renderWithIntl(
      <OrderDetailView
        order={staffOrder({ status: 'DELIVERED', paymentStatus: 'PAID' })}
        payments={summary({ capturedPoysha: 256000, outstandingPoysha: 0, transactions: [charge] })}
      />,
    );

    const payment = screen.getByRole('region', { name: 'Payment' });
    expect(within(payment).getByText('Cash on delivery · Paid')).toBeInTheDocument();
    expect(within(payment).getByText('Still owed').nextSibling).toHaveTextContent('৳0.00');
    expect(within(payment).getByText(/Payment · Cash on delivery ·/)).toBeInTheDocument();
  });

  it('offers to record cash only on a cash order out for delivery that still owes', () => {
    const { unmount } = renderWithIntl(
      <OrderDetailView order={staffOrder({ status: 'DISPATCHED' })} payments={summary()} />,
    );
    expect(screen.getByRole('heading', { name: 'Record cash collected' })).toBeInTheDocument();
    expect(screen.getByLabelText('Amount (taka)')).toHaveValue('2560.00');
    unmount();

    renderWithIntl(
      <OrderDetailView order={staffOrder({ status: 'PICKING' })} payments={summary()} />,
    );
    expect(
      screen.queryByRole('heading', { name: 'Record cash collected' }),
    ).not.toBeInTheDocument();
  });

  it('offers a refund only once money was received', () => {
    const { unmount } = renderWithIntl(
      <OrderDetailView order={staffOrder()} payments={summary()} />,
    );
    expect(screen.queryByRole('heading', { name: 'Refund money' })).not.toBeInTheDocument();
    unmount();

    renderWithIntl(
      <OrderDetailView
        order={staffOrder({ status: 'DELIVERED' })}
        payments={summary({ capturedPoysha: 256000, outstandingPoysha: 0 })}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Refund money' })).toBeInTheDocument();
  });

  it('counts a refund on its way apart, and offers no second one for the same money', () => {
    const online = staffOrder({
      status: 'DELIVERED',
      paymentMethod: 'SSLCOMMERZ',
      paymentStatus: 'PAID',
    });
    const refund = {
      ...charge,
      id: 'refund-1',
      method: 'SSLCOMMERZ' as const,
      direction: 'REFUND' as const,
      status: 'PENDING' as const,
      refundProgress: 'ON_ITS_WAY' as const,
    };
    const shown = (amountPoysha: number) =>
      renderWithIntl(
        <OrderDetailView
          order={online}
          payments={summary({
            capturedPoysha: 256000,
            outstandingPoysha: 0,
            transactions: [
              { ...charge, method: 'SSLCOMMERZ' },
              { ...refund, amountPoysha },
            ],
          })}
        />,
      );

    const { unmount } = shown(256000);
    const payment = screen.getByRole('region', { name: 'Payment' });
    expect(within(payment).getByText('Refund on its way').nextSibling).toHaveTextContent(
      '৳2,560.00',
    );
    expect(within(payment).getByText(/Refund · SSLCommerz ·/)).toHaveTextContent('On its way');
    expect(screen.queryByRole('heading', { name: 'Refund money' })).not.toBeInTheDocument();
    unmount();

    shown(100000);
    expect(screen.getByRole('heading', { name: 'Refund money' })).toBeInTheDocument();
  });

  it('puts a payment to check before the next step', () => {
    renderWithIntl(
      <OrderDetailView
        order={staffOrder({ status: 'CONFIRMED', paymentStatus: 'PAID', paymentHeld: true })}
        payments={summary()}
      />,
    );

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual(['Check this payment', 'Next step']);
  });

  it('keeps the order on screen when its payments cannot be loaded', () => {
    renderWithIntl(<OrderDetailView order={staffOrder()} payments={{ ok: false, status: 503 }} />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Payments for this order could not be loaded just now.',
    );
    expect(screen.getByRole('region', { name: 'Items' })).toBeInTheDocument();
  });

  it('says when an order came without an account, with the email given for it', () => {
    const { unmount } = renderWithIntl(
      <OrderDetailView
        order={staffOrder({ isGuest: true, guestEmail: 'guest@example.com' })}
        payments={summary()}
      />,
    );
    const deliver = screen.getByRole('region', { name: 'Deliver to' });
    expect(within(deliver).getByText('No account')).toBeInTheDocument();
    expect(within(deliver).getByText('guest@example.com')).toBeInTheDocument();
    expect(
      within(deliver).getByText('Email given with the order (not confirmed)'),
    ).toBeInTheDocument();
    unmount();

    renderWithIntl(<OrderDetailView order={staffOrder()} payments={summary()} />);
    expect(screen.queryByText('No account')).not.toBeInTheDocument();
    expect(screen.queryByText(/Email given with the order/)).not.toBeInTheDocument();
  });
});
