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

  it.each(['SSLCOMMERZ', 'BKASH'] as const)(
    'shows confirming an unpaid %s order as unavailable, saying why',
    (paymentMethod) => {
      renderWithIntl(
        <OrderMoves order={staffOrder({ paymentMethod, paymentStatus: 'PENDING' })} />,
      );

      const confirm = screen.getByRole('button', { name: 'Confirm order' });
      expect(confirm).toBeDisabled();
      expect(confirm).toHaveAccessibleDescription(
        /An order paid online is confirmed when its payment arrives/,
      );
      expect(screen.getByRole('button', { name: 'Cancel order' })).toBeEnabled();
    },
  );

  it('shows picking as unavailable until the payment is approved, and cancelling as possible', () => {
    const held = staffOrder({ status: 'CONFIRMED', paymentStatus: 'PAID', paymentHeld: true });
    const { rerender } = renderWithIntl(<OrderMoves order={held} />);

    const picking = screen.getByRole('button', { name: 'Start picking' });
    expect(picking).toBeDisabled();
    expect(picking).toHaveAccessibleDescription('The order goes on once the payment is approved.');
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeEnabled();

    rerender(<OrderMoves order={{ ...held, paymentHeld: false }} />);
    expect(screen.getByRole('button', { name: 'Start picking' })).toBeEnabled();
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

  describe('a cash order placed without an account', () => {
    const TICK = 'I called this number and the customer wants the order';

    it('cannot be confirmed until staff say they called, and can always be cancelled', async () => {
      renderWithIntl(<OrderMoves order={staffOrder({ isGuest: true })} />);

      const confirm = screen.getByRole('button', { name: 'Confirm order' });
      expect(confirm).toBeDisabled();
      expect(confirm).toHaveAccessibleDescription(
        'Tick the box after the call. Then the order can be confirmed.',
      );
      expect(screen.getByRole('button', { name: 'Cancel order' })).toBeEnabled();
      expect(screen.getByRole('group', { name: 'Call before confirming' })).toHaveTextContent(
        'Call +8801712345678 and make sure the customer wants it.',
      );

      fireEvent.click(screen.getByRole('checkbox', { name: TICK }));
      expect(confirm).toBeEnabled();
      fireEvent.click(confirm);

      await waitFor(() => expect(transitionOrderAction).toHaveBeenCalled());
      expect(sent()).toEqual({
        orderId: 'order-1',
        note: '',
        calledCustomer: 'on',
        status: 'CONFIRMED',
      });
    });

    it.each([
      ['once confirmed', { status: 'CONFIRMED' as const }],
      ['once it was paid online after all', { paymentStatus: 'PAID' as const }],
      ['for an online order', { paymentMethod: 'SSLCOMMERZ' as const }],
      ['for a customer with an account', { isGuest: false }],
    ])('asks for no call %s', (_case, change) => {
      renderWithIntl(<OrderMoves order={staffOrder({ isGuest: true, ...change })} />);
      expect(screen.queryByRole('checkbox', { name: TICK })).not.toBeInTheDocument();
    });
  });
});
