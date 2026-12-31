import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithIntl } from '../../../test/intl';
import { PaymentChooser } from '../PaymentChooser';

describe('PaymentChooser', () => {
  it('states cash on delivery when it is the only method, with nothing to choose', () => {
    renderWithIntl(<PaymentChooser methods={['CASH_ON_DELIVERY']} outsideRange={null} />);
    expect(screen.getByText('Cash on delivery')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText(/Online payment is for orders/)).not.toBeInTheDocument();
  });

  it('says which orders can be paid online when this one cannot', () => {
    const outsideRange = { minPoysha: 1_000, maxPoysha: 50_000_000 };
    const { unmount } = renderWithIntl(
      <PaymentChooser methods={['CASH_ON_DELIVERY']} outsideRange={outsideRange} />,
    );
    expect(
      screen.getByText('Online payment is for orders from ৳10.00 to ৳500,000.00.'),
    ).toBeInTheDocument();
    unmount();

    renderWithIntl(
      <PaymentChooser methods={['CASH_ON_DELIVERY']} outsideRange={outsideRange} />,
      'bn',
    );
    expect(screen.getByText(/^৳১০\.০০ থেকে ৳৫,০০,০০০\.০০-এর অর্ডারে/)).toBeInTheDocument();
  });

  it('offers online payment, naming who takes it and what they are told', () => {
    renderWithIntl(
      <PaymentChooser methods={['CASH_ON_DELIVERY', 'SSLCOMMERZ']} outsideRange={null} />,
    );
    const online = screen.getByRole('radio', { name: /^Pay online/ });
    expect(online).toHaveAttribute('value', 'SSLCOMMERZ');
    expect(online).toHaveAttribute('form', 'place-order');
    expect(online).not.toBeChecked();
    expect(
      screen.getByText(/SSLCommerz receives your name, contact details and address/),
    ).toBeInTheDocument();
  });

  it.each([
    ['beside cash', ['CASH_ON_DELIVERY', 'SSLCOMMERZ']],
    ['on its own', ['SSLCOMMERZ']],
  ] as const)('says that online payment is a test when it is offered %s', (_where, methods) => {
    const { unmount } = renderWithIntl(
      <PaymentChooser methods={methods} outsideRange={null} testMode />,
    );
    expect(
      screen.getByText(
        'This is a test payment page. No real money is taken, so do not enter your own card or wallet details.',
      ),
    ).toBeInTheDocument();
    unmount();

    renderWithIntl(<PaymentChooser methods={methods} outsideRange={null} testMode />, 'bn');
    expect(screen.getByText(/^এটি পরীক্ষামূলক পেমেন্ট/)).toBeInTheDocument();
  });

  it('says nothing about a test for real payments, or for cash alone', () => {
    const { unmount } = renderWithIntl(
      <PaymentChooser methods={['CASH_ON_DELIVERY', 'SSLCOMMERZ']} outsideRange={null} />,
    );
    expect(screen.queryByText(/test payment/)).not.toBeInTheDocument();
    unmount();

    renderWithIntl(<PaymentChooser methods={['CASH_ON_DELIVERY']} outsideRange={null} testMode />);
    expect(screen.queryByText(/test payment/)).not.toBeInTheDocument();
  });

  it('offers each method as a radio joined to the place-order form, cash first', () => {
    renderWithIntl(<PaymentChooser methods={['CASH_ON_DELIVERY', 'BKASH']} outsideRange={null} />);
    const cash = screen.getByRole('radio', { name: /Cash on delivery/ });
    const bkash = screen.getByRole('radio', { name: /bKash/ });

    expect(cash).toBeChecked();
    expect(bkash).not.toBeChecked();
    for (const radio of [cash, bkash]) {
      expect(radio).toHaveAttribute('form', 'place-order');
      expect(radio).toHaveAttribute('name', 'paymentMethod');
    }
    expect(bkash).toHaveAttribute('value', 'BKASH');
    expect(screen.getByRole('group', { name: 'How would you like to pay?' })).toBeInTheDocument();
  });

  it('keeps the bKash name as written on a Bangla page', () => {
    renderWithIntl(
      <PaymentChooser methods={['CASH_ON_DELIVERY', 'BKASH']} outsideRange={null} />,
      'bn',
    );
    expect(screen.getByRole('radio', { name: /^bKash/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /ক্যাশ অন ডেলিভারি/ })).toBeChecked();
  });

  it('states paying online when it is the only method, and sends it with the order', () => {
    renderWithIntl(
      <>
        <form id="place-order" />
        <PaymentChooser methods={['SSLCOMMERZ']} outsideRange={null}>
          <p>Why there is no cash</p>
        </PaymentChooser>
      </>,
    );
    expect(screen.getByText('Pay online')).toBeInTheDocument();
    expect(screen.getByText('Why there is no cash')).toBeInTheDocument();
    expect(screen.queryByText('Cash on delivery')).not.toBeInTheDocument();
    const form = document.getElementById('place-order') as HTMLFormElement;
    expect(new FormData(form).get('paymentMethod')).toBe('SSLCOMMERZ');
  });

  it('names no method when none can take the order', () => {
    renderWithIntl(
      <PaymentChooser methods={[]} outsideRange={null}>
        <p>Too large</p>
      </PaymentChooser>,
    );
    expect(screen.getByText('Too large')).toBeInTheDocument();
    expect(screen.queryByText('Cash on delivery')).not.toBeInTheDocument();
  });
});
