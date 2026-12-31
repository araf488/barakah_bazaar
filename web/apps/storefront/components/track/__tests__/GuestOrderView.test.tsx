import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { guestOrder } from '../../../test/guest';
import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/guest/actions', () => ({
  forgetOrderAction: vi.fn(),
  payGuestOrderAction: vi.fn(),
}));
vi.mock('../../../lib/payments/actions', () => ({ orderPaymentAction: vi.fn() }));

const { GuestOrderView } = await import('../GuestOrderView');

const VIEW = { order: guestOrder(), justPlaced: false, offer: null, paymentError: null };
const CALL = /We will call your number soon to confirm the order\. You pay ৳2,560\.00 in cash/;

describe('GuestOrderView', () => {
  it('thanks a shopper who has just ordered, with the number to keep and the call to expect', () => {
    renderWithIntl(<GuestOrderView {...VIEW} justPlaced />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Thank you. Your order is placed.' }),
    ).toBeInTheDocument();
    expect(screen.getByText('BB-20261231-000042')).toBeInTheDocument();
    expect(screen.getByText(/^Keep this number\./)).toBeInTheDocument();
    expect(screen.getByText(CALL)).toBeInTheDocument();
  });

  it('later shows where the order is, what is in it and the place without the street', () => {
    renderWithIntl(<GuestOrderView {...VIEW} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Order BB-20261231-000042' }),
    ).toBeInTheDocument();
    const tracking = screen.getByRole('region', { name: 'Where your order is' });
    expect(within(tracking).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('Ajwa Dates')).toBeInTheDocument();
    expect(screen.getByText('Savar, Dhaka')).toBeInTheDocument();
    expect(within(tracking).getByRole('link', { name: 'Contact us' })).toHaveAttribute(
      'href',
      '/en/contact',
    );
  });

  it.each([
    ['it is confirmed', { status: 'CONFIRMED' as const }],
    ['it is cancelled', { status: 'CANCELLED' as const }],
    ['it is paid online', { paymentMethod: 'SSLCOMMERZ' as const }],
    ['cash turned into a payment', { paymentStatus: 'PAID' as const }],
  ])('promises no call once %s', (_case, change) => {
    renderWithIntl(<GuestOrderView {...VIEW} order={guestOrder(change)} />);
    expect(screen.queryByText(CALL)).not.toBeInTheDocument();
  });

  it('offers to pay while the order waits for it, with why the last try did not start', () => {
    renderWithIntl(
      <GuestOrderView
        {...VIEW}
        order={guestOrder({ paymentMethod: 'SSLCOMMERZ' })}
        offer="waiting"
        paymentError="gateway"
      />,
    );
    expect(screen.getByRole('button', { name: 'Pay ৳2,560.00 online' })).toBeEnabled();
    expect(screen.getByRole('alert')).toHaveTextContent('The payment page could not be opened.');
  });

  it('says a refund is on its way', () => {
    renderWithIntl(
      <GuestOrderView
        {...VIEW}
        order={guestOrder({
          status: 'CANCELLED',
          paymentMethod: 'SSLCOMMERZ',
          paymentStatus: 'PAID',
          refundOnItsWayPoysha: 256_000,
        })}
      />,
    );
    expect(screen.getByRole('region', { name: 'Your refund is on its way' })).toHaveTextContent(
      '৳2,560.00',
    );
  });

  it('can be left for another order', () => {
    renderWithIntl(<GuestOrderView {...VIEW} />);
    expect(screen.getByRole('button', { name: 'Look up another order' })).toBeEnabled();
  });
});
