import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { staffOrder } from './fixtures';

vi.mock('../../../../lib/admin/payments/actions', () => ({ approvePaymentAction: vi.fn() }));

const { PaymentCheck } = await import('../PaymentCheck');
const { approvePaymentAction } = await import('../../../../lib/admin/payments/actions');

const held = staffOrder({
  status: 'CONFIRMED',
  paymentMethod: 'SSLCOMMERZ',
  paymentStatus: 'PAID',
  paymentHeld: true,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(approvePaymentAction).mockResolvedValue({ status: 'done', at: 1 });
});

describe('PaymentCheck', () => {
  it('says what is wrong, where to look, and what to do when it is not genuine', () => {
    renderWithIntl(<PaymentCheck order={held} />);

    const panel = screen.getByRole('region', { name: 'Check this payment' });
    expect(panel).toHaveTextContent('marked this payment as high risk');
    expect(panel).toHaveTextContent('in the SSLCommerz merchant portal');
    expect(panel).toHaveTextContent('cancel the order: the money is refunded automatically');
  });

  it('approves this order’s payment, and still says so once the panel has gone', async () => {
    const { rerender } = renderWithIntl(<PaymentCheck order={held} />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve payment' }));
    await waitFor(() => expect(approvePaymentAction).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(vi.mocked(approvePaymentAction).mock.calls[0]![1])).toEqual({
      orderId: 'order-1',
    });
    const said = await screen.findByRole('status');

    rerender(<PaymentCheck order={{ ...held, paymentHeld: false }} />);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(said).toBeInTheDocument();
    expect(said).toHaveTextContent('Payment approved. The order can be picked now.');
  });

  it('shows why an approval was refused, and keeps the panel', async () => {
    vi.mocked(approvePaymentAction).mockResolvedValue({
      status: 'error',
      message: 'The payment for this order is not waiting for approval. Reload the order.',
      at: 2,
    });
    renderWithIntl(<PaymentCheck order={held} />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve payment' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('is not waiting for approval');
    expect(screen.getByRole('button', { name: 'Approve payment' })).toBeEnabled();
  });

  it('shows nothing for any other order', () => {
    const { container } = renderWithIntl(<PaymentCheck order={staffOrder()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
