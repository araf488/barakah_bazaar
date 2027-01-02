import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../../test/intl';

vi.mock('../../../../lib/admin/payments/actions', () => ({
  collectCashAction: vi.fn(),
  refundOrderAction: vi.fn(),
}));

const actions = await import('../../../../lib/admin/payments/actions');
const { CollectCashForm, RefundForm } = await import('../MoneyForms');

const sent = (action: unknown) =>
  Object.fromEntries(vi.mocked(action as (p: unknown, f: FormData) => unknown).mock.calls[0]![1]);

beforeEach(() => vi.clearAllMocks());

describe('CollectCashForm', () => {
  it('starts at the balance owed and sends the amount and note', async () => {
    vi.mocked(actions.collectCashAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<CollectCashForm orderId="o1" outstandingPoysha={125050} />);

    expect(screen.getByLabelText('Amount (taka)')).toHaveValue('1250.50');
    fireEvent.change(screen.getByLabelText('Note (optional)'), {
      target: { value: 'Rider Karim' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record cash' }));

    await waitFor(() => expect(actions.collectCashAction).toHaveBeenCalled());
    expect(sent(actions.collectCashAction)).toEqual({
      orderId: 'o1',
      amount: '1250.50',
      note: 'Rider Karim',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Cash recorded.');
  });

  it('starts again from the new balance once cash was recorded', () => {
    const { rerender } = renderWithIntl(
      <CollectCashForm orderId="o1" outstandingPoysha={125050} />,
    );
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'Half' } });

    rerender(<CollectCashForm orderId="o1" outstandingPoysha={50000} />);

    expect(screen.getByLabelText('Amount (taka)')).toHaveValue('500.00');
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('');
  });
});

describe('RefundForm', () => {
  it('says under the amount what leaving it empty does', () => {
    renderWithIntl(<RefundForm orderId="o1" />);

    expect(screen.getByLabelText('Amount (taka)')).toHaveAccessibleDescription(
      'Leave empty to refund everything received.',
    );
    expect(screen.getByLabelText('Reason (optional)')).not.toHaveAttribute('aria-describedby');
  });

  it('asks first, naming the amount, and sends nothing until confirmed', async () => {
    vi.mocked(actions.refundOrderAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<RefundForm orderId="o1" />);
    fireEvent.change(screen.getByLabelText('Amount (taka)'), {
      target: { value: '200' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Refund' }));
    expect(actions.refundOrderAction).not.toHaveBeenCalled();
    expect(
      screen.getByRole('group', { name: 'Refund ৳200.00 to the customer?' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yes, refund' }));
    await waitFor(() => expect(actions.refundOrderAction).toHaveBeenCalled());
    expect(sent(actions.refundOrderAction)).toEqual({ orderId: 'o1', amount: '200', reason: '' });
    expect(await screen.findByRole('status')).toHaveTextContent('Refund recorded.');
    expect(screen.getByLabelText('Amount (taka)')).toHaveValue('');
  });

  it('says a refund the provider only accepted is on its way, not recorded', async () => {
    vi.mocked(actions.refundOrderAction).mockResolvedValue({
      status: 'done',
      at: 1,
      message: 'The provider accepted the refund and it is on its way.',
    });
    renderWithIntl(<RefundForm orderId="o1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Refund' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, refund' }));

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent('The provider accepted the refund and it is on its way.');
    expect(notice).not.toHaveTextContent('Refund recorded.');
  });

  it('asks about everything received when no amount is given', () => {
    renderWithIntl(<RefundForm orderId="o1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Refund' }));

    expect(
      screen.getByRole('group', { name: 'Refund everything received to the customer?' }),
    ).toBeInTheDocument();
  });

  it('shows the API’s reason and keeps what was typed', async () => {
    vi.mocked(actions.refundOrderAction).mockResolvedValue({
      status: 'error',
      message: 'A refund cannot exceed the amount captured.',
      at: 2,
    });
    renderWithIntl(<RefundForm orderId="o1" />);
    fireEvent.change(screen.getByLabelText('Amount (taka)'), {
      target: { value: '9999' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Refund' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, refund' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A refund cannot exceed the amount captured.',
    );
    expect(screen.getByLabelText('Amount (taka)')).toHaveValue('9999');
  });
});
