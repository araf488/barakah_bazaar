import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/guest/actions', () => ({ trackOrderAction: vi.fn() }));

const { TrackOrderForm } = await import('../TrackOrderForm');
const { trackOrderAction } = await import('../../../lib/guest/actions');

const EMPTY = { orderNumber: '', phone: '', initialError: null };

beforeEach(() => vi.clearAllMocks());

describe('TrackOrderForm', () => {
  it('sends the number and the phone', async () => {
    vi.mocked(trackOrderAction).mockResolvedValue({ status: 'idle' });
    renderWithIntl(<TrackOrderForm {...EMPTY} orderNumber="BB-20261231-000042" />);
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '01712345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show my order' }));

    await waitFor(() => expect(trackOrderAction).toHaveBeenCalled());
    expect(Object.fromEntries(vi.mocked(trackOrderAction).mock.calls[0]![1])).toEqual({
      orderNumber: 'BB-20261231-000042',
      phone: '01712345678',
    });
  });

  it.each([
    ['notFound', 'If you were signed in when you ordered, look under your orders.'],
    ['tooFast', 'Please wait a minute and try again.'],
    ['unavailable', 'We could not reach the shop just now.'],
  ] as const)('says why the last look-up showed nothing (%s)', (initialError, words) => {
    renderWithIntl(<TrackOrderForm {...EMPTY} initialError={initialError} />);
    expect(screen.getByRole('alert')).toHaveTextContent(words);
    expect(screen.getByLabelText('Order number')).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('marks the field that is wrong and keeps what was typed', async () => {
    vi.mocked(trackOrderAction).mockResolvedValue({
      status: 'error',
      error: 'phoneInvalid',
      at: 1,
    });
    renderWithIntl(<TrackOrderForm {...EMPTY} initialError="notFound" />);
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show my order' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a Bangladeshi mobile number'),
    );
    expect(screen.getByLabelText('Mobile number')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Mobile number')).toHaveValue('12');
    expect(screen.getByLabelText('Order number')).not.toHaveAttribute('aria-invalid', 'true');
  });
});
