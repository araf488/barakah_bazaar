import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';
import { staffOrder } from './fixtures';

vi.mock('../../../../lib/admin/orders/actions', () => ({ transitionOrderAction: vi.fn() }));

const { OrderMoves } = await import('../OrderMoves');
const { transitionOrderAction } = await import('../../../../lib/admin/orders/actions');

const sent = () => Object.fromEntries(vi.mocked(transitionOrderAction).mock.calls[0]![1]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(transitionOrderAction).mockResolvedValue({ status: 'done', at: 1 });
});

describe('OrderMoves', () => {
  it('offers exactly the next steps the state machine allows', () => {
    renderWithIntl(<OrderMoves order={staffOrder({ status: 'PICKING' })} />);

    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Mark out for delivery',
      'Cancel order',
    ]);
  });

  it('sends the pressed step with the note', async () => {
    renderWithIntl(<OrderMoves order={staffOrder()} />);

    fireEvent.change(screen.getByLabelText('Note for the history (optional)'), {
      target: { value: 'Called the customer' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm order' }));

    await waitFor(() => expect(transitionOrderAction).toHaveBeenCalled());
    expect(sent()).toEqual({
      orderId: 'order-1',
      note: 'Called the customer',
      status: 'CONFIRMED',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Order updated.');
  });

  it('asks before cancelling, says what it does, and can be called off', async () => {
    renderWithIntl(<OrderMoves order={staffOrder()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    expect(transitionOrderAction).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Are you sure?' })).toHaveTextContent(
      'returns the reserved stock and cannot be undone',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.queryByRole('group', { name: 'Are you sure?' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(transitionOrderAction).toHaveBeenCalled());
    expect(sent()).toMatchObject({ status: 'CANCELLED' });
  });

  it('warns that marking refunded sends no money', () => {
    renderWithIntl(<OrderMoves order={staffOrder({ status: 'DELIVERED' })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark refunded' }));

    expect(screen.getByRole('group', { name: 'Are you sure?' })).toHaveTextContent(
      'It does not send money',
    );
  });

  it('shows confirming an unpaid bKash order as unavailable, saying why', () => {
    renderWithIntl(
      <OrderMoves order={staffOrder({ paymentMethod: 'BKASH', paymentStatus: 'PENDING' })} />,
    );

    const confirm = screen.getByRole('button', { name: 'Confirm order' });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(
      /A bKash order is confirmed when its payment arrives/,
    );
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeEnabled();
  });

  it('shows a refusal and keeps the note', async () => {
    vi.mocked(transitionOrderAction).mockResolvedValue({
      status: 'error',
      message: 'This order changed while you were working on it. Reload it and try again.',
      at: 2,
    });
    renderWithIntl(<OrderMoves order={staffOrder()} />);
    fireEvent.change(screen.getByLabelText('Note for the history (optional)'), {
      target: { value: 'Keep me' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirm order' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This order changed while you were working on it.',
    );
    expect(screen.getByLabelText('Note for the history (optional)')).toHaveValue('Keep me');
  });

  it('clears the note once the order moved', () => {
    const { rerender } = renderWithIntl(<OrderMoves order={staffOrder()} />);
    fireEvent.change(screen.getByLabelText('Note for the history (optional)'), {
      target: { value: 'Done' },
    });

    rerender(<OrderMoves order={staffOrder({ status: 'CONFIRMED' })} />);

    expect(screen.getByLabelText('Note for the history (optional)')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Start picking' })).toBeInTheDocument();
  });

  it('says a closed order can take no more steps', () => {
    renderWithIntl(<OrderMoves order={staffOrder({ status: 'CANCELLED' })} />);

    expect(
      screen.getByText('This order is closed. Nothing more can happen to it.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
