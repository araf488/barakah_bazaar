import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '../../../test/intl';

vi.mock('../../../lib/payments/actions', () => ({ orderPaymentAction: vi.fn() }));
vi.mock('../../../lib/guest/actions', () => ({ payGuestOrderAction: vi.fn() }));

const { OnlinePayPanel } = await import('../OnlinePayPanel');
const { orderPaymentAction } = await import('../../../lib/payments/actions');

const { payGuestOrderAction } = await import('../../../lib/guest/actions');

const PROPS = { orderId: 'order-1', totalPoysha: 256000, offer: 'waiting' } as const;
const payButton = () => screen.getByRole('button', { name: 'Pay ৳2,560.00 online' });
const switchButton = () => screen.getByRole('button', { name: 'Pay in cash on delivery instead' });

beforeEach(() => vi.clearAllMocks());

describe('OnlinePayPanel', () => {
  it('offers to pay the total online or to switch to cash', () => {
    renderWithIntl(<OnlinePayPanel {...PROPS} />);
    expect(screen.getByRole('heading', { name: 'Waiting for your payment' })).toBeInTheDocument();
    expect(payButton()).toBeEnabled();
    expect(switchButton()).toBeEnabled();
  });

  it('pays online for this order', async () => {
    vi.mocked(orderPaymentAction).mockResolvedValue({ status: 'idle' });
    renderWithIntl(<OnlinePayPanel {...PROPS} />);
    fireEvent.click(payButton());

    await waitFor(() => expect(orderPaymentAction).toHaveBeenCalled());
    const form = vi.mocked(orderPaymentAction).mock.calls[0]![1];
    expect(Object.fromEntries(form)).toEqual({ orderId: 'order-1' });
  });

  it('asks to switch this order to cash', async () => {
    vi.mocked(orderPaymentAction).mockResolvedValue({ status: 'switched' });
    renderWithIntl(<OnlinePayPanel {...PROPS} />);
    fireEvent.click(switchButton());

    await waitFor(() => expect(orderPaymentAction).toHaveBeenCalled());
    const form = vi.mocked(orderPaymentAction).mock.calls[0]![1];
    expect(Object.fromEntries(form)).toEqual({ orderId: 'order-1', intent: 'cod' });
  });

  it('shows why the payment could not start before the page opened', () => {
    renderWithIntl(<OnlinePayPanel {...PROPS} initialError="gateway" />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The payment page could not be opened. Please try again.',
    );
  });

  it('replaces that reason with the result of its own attempt', async () => {
    vi.mocked(orderPaymentAction).mockResolvedValue({ status: 'error', error: 'tooFast', at: 1 });
    renderWithIntl(<OnlinePayPanel {...PROPS} initialError="gateway" />);
    fireEvent.click(payButton());

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too many tries'));
  });

  it('says it is done once the page shows the order switched to cash', async () => {
    vi.mocked(orderPaymentAction).mockResolvedValue({ status: 'switched' });
    const { rerender } = renderWithIntl(<OnlinePayPanel {...PROPS} />);
    fireEvent.click(switchButton());
    await waitFor(() => expect(orderPaymentAction).toHaveBeenCalled());

    rerender(<OnlinePayPanel {...PROPS} offer={null} />);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Done. You will pay in cash when the order arrives.',
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says why when the order stopped waiting for payment', async () => {
    vi.mocked(orderPaymentAction).mockResolvedValue({
      status: 'error',
      error: 'alreadyPaid',
      at: 1,
    });
    const { rerender } = renderWithIntl(<OnlinePayPanel {...PROPS} />);
    fireEvent.click(payButton());
    await screen.findByRole('alert');

    rerender(<OnlinePayPanel {...PROPS} offer={null} />);

    expect(screen.getByRole('alert')).toHaveTextContent('This order is already paid.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows nothing for an order that does not wait for a payment', () => {
    const { container } = renderWithIntl(<OnlinePayPanel {...PROPS} offer={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe('for a cash order', () => {
    const CASH = { ...PROPS, offer: 'insteadOfCash' } as const;

    it('offers to pay online as a choice, with nothing to switch and no hurry', () => {
      renderWithIntl(<OnlinePayPanel {...CASH} />);
      expect(
        screen.getByRole('heading', { name: 'Pay online now if you like' }),
      ).toBeInTheDocument();
      expect(screen.getByText(/it still comes, and you pay in cash/)).toBeInTheDocument();
      expect(screen.queryByText('Waiting for your payment')).not.toBeInTheDocument();
      expect(screen.queryByText(/for a short time only/)).not.toBeInTheDocument();
      expect(screen.getAllByRole('button')).toEqual([payButton()]);
    });

    it('pays online for this order', async () => {
      vi.mocked(orderPaymentAction).mockResolvedValue({ status: 'idle' });
      renderWithIntl(<OnlinePayPanel {...CASH} />);
      fireEvent.click(payButton());

      await waitFor(() => expect(orderPaymentAction).toHaveBeenCalled());
      const form = vi.mocked(orderPaymentAction).mock.calls[0]![1];
      expect(Object.fromEntries(form)).toEqual({ orderId: 'order-1' });
    });

    it('says to pay in cash when the rider set out first, and takes the button away', async () => {
      vi.mocked(orderPaymentAction).mockResolvedValue({
        status: 'error',
        error: 'riderHasOrder',
        at: 1,
      });
      const { rerender } = renderWithIntl(<OnlinePayPanel {...CASH} />);
      fireEvent.click(payButton());
      await screen.findByRole('alert');

      rerender(<OnlinePayPanel {...CASH} offer={null} />);

      expect(screen.getByRole('alert')).toHaveTextContent(
        'The rider is already on the way with this order. Please pay in cash when it arrives.',
      );
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('says it in Bangla', () => {
      renderWithIntl(<OnlinePayPanel {...CASH} />, 'bn');
      expect(
        screen.getByRole('heading', { name: 'চাইলে এখনই অনলাইনে পরিশোধ করুন' }),
      ).toBeInTheDocument();
    });
  });

  it('writes the total in Bengali digits on a Bangla page', () => {
    renderWithIntl(<OnlinePayPanel {...PROPS} />, 'bn');
    expect(
      screen.getByRole('button', { name: 'অনলাইনে ৳২,৫৬০.০০ পরিশোধ করুন' }),
    ).toBeInTheDocument();
  });

  describe('for an order placed without an account', () => {
    const GUEST = { ...PROPS, orderId: null };

    it('pays the remembered order, naming none, and offers no switch to cash', async () => {
      vi.mocked(payGuestOrderAction).mockResolvedValue({ status: 'idle' });
      renderWithIntl(<OnlinePayPanel {...GUEST} />);

      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(screen.getByText(/the order is cancelled and you owe nothing/)).toBeInTheDocument();
      expect(document.querySelector('[name="orderId"]')).toBeNull();
      fireEvent.click(payButton());

      await waitFor(() => expect(payGuestOrderAction).toHaveBeenCalled());
      expect(orderPaymentAction).not.toHaveBeenCalled();
    });

    it.each([
      ['tooManyAttempts', 'Please contact us and we will sort it out.'],
      ['onlineUnavailable', 'Please try again soon, or contact us.'],
      ['amountNotTaken', 'Please contact us.'],
      ['gateway', 'The payment page could not be opened. Please try again.'],
    ] as const)('says what to do about %s without suggesting cash', (error, words) => {
      renderWithIntl(<OnlinePayPanel {...GUEST} initialError={error} />);
      expect(screen.getByRole('alert')).toHaveTextContent(words);
      expect(screen.getByRole('alert')).not.toHaveTextContent('cash');
    });
  });
});
