import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { serverCart } from '../../../../test/cart';
import { quote } from '../../../../test/checkout';
import { renderWithIntl } from '../../../../test/intl';

vi.mock('../../../../lib/guest/actions', () => ({ placeGuestOrderAction: vi.fn() }));

const { GuestOrderSummary } = await import('../GuestOrderSummary');
const { placeGuestOrderAction } = await import('../../../../lib/guest/actions');
const { fromServerCart } = await import('../../../../lib/cart/view');

const READY = {
  cart: { ...fromServerCart(serverCart()), mode: 'guest' as const },
  quote: { ok: true as const, quote: quote({ freeDeliveryShortfallPoysha: 5000 }) },
  blocker: null,
  methods: ['CASH_ON_DELIVERY'] as const,
};
const placeButton = () => screen.getByRole('button', { name: 'Place order' });

beforeEach(() => vi.clearAllMocks());

describe('GuestOrderSummary', () => {
  it('sends the total that is on the page with the order', async () => {
    vi.mocked(placeGuestOrderAction).mockResolvedValue({ status: 'idle' });
    renderWithIntl(<GuestOrderSummary {...READY} />);

    expect(screen.getByText('৳2,560.00', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('Add ৳50.00 more for free delivery.')).toBeInTheDocument();
    expect(placeButton()).toHaveAccessibleDescription('You pay ৳2,560.00 in cash when it arrives.');
    fireEvent.click(placeButton());

    await waitFor(() => expect(placeGuestOrderAction).toHaveBeenCalled());
    expect(Object.fromEntries(vi.mocked(placeGuestOrderAction).mock.calls[0]![1])).toEqual({
      seenTotalPoysha: '256000',
    });
  });

  it('says that we call first, and that promo codes need an account', () => {
    renderWithIntl(<GuestOrderSummary {...READY} />);

    expect(
      screen.getByText('We will call your number to confirm the order before we pack it.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Promo code')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/en/sign-in?next=%2Fcheckout',
    );
  });

  it('waits for the details without calling it a fault', () => {
    renderWithIntl(<GuestOrderSummary {...READY} quote={null} blocker="noDetails" />);

    expect(placeButton()).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(placeButton()).toHaveAccessibleDescription(/^Fill in the delivery details first/);
    expect(screen.getByText('Once we have an address', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.queryByText(/in cash when it arrives/)).not.toBeInTheDocument();
  });

  it('says why an order cannot be placed, and why one was refused', async () => {
    const { unmount } = renderWithIntl(<GuestOrderSummary {...READY} blocker="cashTooLarge" />);
    expect(placeButton()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('too large for cash without an account');
    unmount();

    vi.mocked(placeGuestOrderAction).mockResolvedValue({
      status: 'error',
      error: 'tooManyCashOrders',
      at: 1,
    });
    renderWithIntl(<GuestOrderSummary {...READY} />);
    fireEvent.click(placeButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This number already has 2 cash orders on the way.',
    );
  });

  it('is an online order from the start when cash is not offered, with no call to wait for', () => {
    renderWithIntl(<GuestOrderSummary {...READY} methods={['SSLCOMMERZ']} />);

    expect(screen.getByRole('button', { name: 'Place order and pay online' })).toBeEnabled();
    expect(screen.queryByText(/We will call your number/)).not.toBeInTheDocument();
  });
});
