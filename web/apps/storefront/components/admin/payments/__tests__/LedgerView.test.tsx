import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PaymentTransaction } from '../../../../lib/admin/payments/api';
import { renderWithIntl } from '../../../../test/intl';

vi.mock('../../../../lib/admin/payments/actions', () => ({ resolveClaimAction: vi.fn() }));

const { LedgerView } = await import('../LedgerView');
const { resolveClaimAction } = await import('../../../../lib/admin/payments/actions');

const row = (overrides: Partial<PaymentTransaction> = {}): PaymentTransaction => ({
  id: 't1',
  orderId: 'order-1',
  method: 'BKASH',
  direction: 'CHARGE',
  status: 'CAPTURED',
  amountPoysha: 256000,
  gatewayReference: 'PAY123',
  gatewayTransactionId: 'TRX123',
  failureReason: null,
  refundProgress: null,
  capturedAt: '2026-12-08T10:00:00.000Z',
  createdAt: '2026-12-08T10:00:00.000Z',
  ...overrides,
});
const STUCK = row({
  id: 'claim-1',
  direction: 'REFUND',
  status: 'PENDING',
  gatewayReference: 'refund:TRX123',
  gatewayTransactionId: null,
  refundProgress: 'NEEDS_CHECK',
});
const FOLLOWED = row({
  id: 'claim-2',
  method: 'SSLCOMMERZ',
  direction: 'REFUND',
  status: 'PENDING',
  refundProgress: 'ON_ITS_WAY',
});
const page = (items: PaymentTransaction[], total = items.length) => ({
  ok: true as const,
  data: { items, total, page: 1, pageSize: 25 },
});

beforeEach(() => vi.clearAllMocks());

describe('LedgerView', () => {
  it('lists each transaction with its kind, method, status, amount, references and order', () => {
    renderWithIntl(
      <LedgerView query={{ page: 1 }} result={page([row(), STUCK])} canResolve={false} />,
    );

    const items = screen.getAllByRole('listitem');
    expect(within(items[0]!).getByText('৳2,560.00')).toBeInTheDocument();
    expect(within(items[0]!).getByText('Reference PAY123')).toBeInTheDocument();
    expect(within(items[0]!).getByText('Transaction TRX123')).toBeInTheDocument();
    expect(within(items[0]!).getByRole('link', { name: 'Order' })).toHaveAttribute(
      'href',
      '/admin/orders/order-1',
    );
    expect(within(items[1]!).getByText('−৳2,560.00')).toBeInTheDocument();
  });

  it('filters by status and kind with labelled fields, and links the stuck refunds', () => {
    renderWithIntl(
      <LedgerView query={{ page: 1, status: 'FAILED' }} result={page([])} canResolve={false} />,
    );

    expect(screen.getByLabelText('Status')).toHaveValue('FAILED');
    expect(screen.getByLabelText('Kind')).toHaveValue('');
    const check = screen.getByRole('link', { name: 'Refunds to check' });
    expect(check).toHaveAttribute(
      'href',
      '/admin/payments?status=PENDING&direction=REFUND&refundProgress=NEEDS_CHECK',
    );
    expect(check).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Refunds on their way' })).toHaveAttribute(
      'href',
      '/admin/payments?status=PENDING&direction=REFUND&refundProgress=ON_ITS_WAY',
    );
    expect(screen.getByText('No transactions match.')).toBeInTheDocument();
  });

  it('marks the list of refunds that is open', () => {
    renderWithIntl(
      <LedgerView
        query={{ page: 1, refundProgress: 'ON_ITS_WAY' }}
        result={page([])}
        canResolve={false}
      />,
    );

    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Refunds on their way');
  });

  it('tells a refund on its way from one to check, and offers no settling for it', () => {
    renderWithIntl(<LedgerView query={{ page: 1 }} result={page([FOLLOWED, STUCK])} canResolve />);

    const [followed, stuck] = screen.getAllByRole('listitem');
    expect(followed).toHaveTextContent('Refund · SSLCommerz · On its way');
    expect(within(followed!).queryByText('Settle this refund')).not.toBeInTheDocument();
    expect(stuck).toHaveTextContent('Refund · bKash · Needs checking');
    expect(within(stuck!).getByText('Settle this refund')).toBeInTheDocument();
  });

  it('names the provider whose portal to look in', () => {
    const stuck = { ...STUCK, method: 'SSLCOMMERZ' as const };
    renderWithIntl(<LedgerView query={{ page: 1 }} result={page([stuck])} canResolve />);

    expect(
      screen.getByText(
        'This refund did not finish by itself. Look the payment up in the SSLCommerz merchant portal before settling it.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'What does the SSLCommerz portal show?', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('SSLCommerz refunded it')).toBeInTheDocument();
  });

  it('lets only a super admin settle a stuck refund', () => {
    const { unmount } = renderWithIntl(
      <LedgerView query={{ page: 1 }} result={page([STUCK])} canResolve={false} />,
    );
    expect(screen.queryByText('Settle this refund')).not.toBeInTheDocument();
    unmount();

    renderWithIntl(<LedgerView query={{ page: 1 }} result={page([STUCK, row()])} canResolve />);
    expect(screen.getAllByText('Settle this refund')).toHaveLength(1);
  });

  it('settles a claim as refunded with bKash’s refund id', async () => {
    vi.mocked(resolveClaimAction).mockResolvedValue({ status: 'done', at: 1 });
    renderWithIntl(<LedgerView query={{ page: 1 }} result={page([STUCK])} canResolve />);
    fireEvent.click(screen.getByText('Settle this refund'));

    expect(screen.getByRole('button', { name: 'Settle refund' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('bKash refunded it'));
    fireEvent.change(screen.getByLabelText('Refund transaction ID (optional)'), {
      target: { value: 'RFD9' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Settle refund' }));

    await waitFor(() => expect(resolveClaimAction).toHaveBeenCalled());
    expect(Object.fromEntries(vi.mocked(resolveClaimAction).mock.calls[0]![1])).toEqual({
      claimId: 'claim-1',
      outcome: 'refunded',
      refundTransactionId: 'RFD9',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Refund settled.');
  });

  it('asks for no transaction id when bKash did not refund', () => {
    renderWithIntl(<LedgerView query={{ page: 1 }} result={page([STUCK])} canResolve />);
    fireEvent.click(screen.getByText('Settle this refund'));

    fireEvent.click(screen.getByLabelText('bKash did not refund it (try again automatically)'));

    expect(screen.queryByLabelText('Refund transaction ID (optional)')).not.toBeInTheDocument();
  });

  it('pages with the filters kept', () => {
    renderWithIntl(
      <LedgerView
        query={{ page: 1, direction: 'REFUND' }}
        result={page([row()], 60)}
        canResolve={false}
      />,
    );

    expect(screen.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/admin/payments?direction=REFUND&page=2',
    );
  });

  it('shows an error with a retry when the ledger cannot be loaded', () => {
    renderWithIntl(
      <LedgerView query={{ page: 1 }} result={{ ok: false, status: 503 }} canResolve={false} />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('The ledger could not be loaded just now.');
  });
});
