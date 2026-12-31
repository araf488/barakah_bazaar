import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../messages/en.json';
import { serverCart } from '../../../../test/cart';
import { quote, slot } from '../../../../test/checkout';
import { guestDetails } from '../../../../test/guest';

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('use-intl/core');
  const messages = (await import('../../../../messages/en.json')).default;
  return {
    getLocale: vi.fn(async () => 'en'),
    getTranslations: vi.fn(async (namespace: 'checkout') =>
      createTranslator({ locale: 'en', messages, namespace }),
    ),
  };
});
vi.mock('../../../../lib/guest/actions', () => ({
  saveGuestDetailsAction: vi.fn(),
  placeGuestOrderAction: vi.fn(),
}));
vi.mock('../../../../lib/geo', () => ({
  fetchDivisions: vi.fn(async () => []),
  fetchDistricts: vi.fn(async () => []),
  fetchUnits: vi.fn(async () => []),
  fetchAreas: vi.fn(async () => []),
}));
vi.mock('../../../../lib/guest/getGuestCheckout', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/guest/getGuestCheckout')>()),
  getGuestCheckout: vi.fn(),
}));
vi.mock('../../../../lib/payments/methods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../lib/payments/methods')>()),
  getPaymentOffer: vi.fn(),
}));

const { GuestCheckout } = await import('../GuestCheckout');
const { getGuestCheckout } = await import('../../../../lib/guest/getGuestCheckout');
const { getPaymentOffer } = await import('../../../../lib/payments/methods');
const { emptyCart, fromServerCart } = await import('../../../../lib/cart/view');
const { cartItem } = await import('../../../../test/cart');

const SERVER_PARTS = new Set(['DeliveryTimeStep', 'DeliveryNote', 'EmptyCheckout']);

/** Awaits the page's own async pieces, which the browser renderer cannot. */
const settle = async (node: ReactNode): Promise<ReactNode> => {
  if (Array.isArray(node)) return Promise.all(node.map(settle));
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ children?: ReactNode }>;
  const type = element.type as { name?: string } & ((props: unknown) => Promise<ReactNode>);
  if (typeof type === 'function' && SERVER_PARTS.has(type.name ?? '')) {
    return settle(await type(element.props));
  }
  const { cloneElement } = await import('react');
  const children = element.props.children;
  if (children === undefined) return element;
  const settled = await settle(children);
  return Array.isArray(settled)
    ? cloneElement(element, {}, ...settled)
    : cloneElement(element, {}, settled);
};
const show = async (editing = false) =>
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Dhaka">
      {await settle(await GuestCheckout({ editing }))}
    </NextIntlClientProvider>,
  );

const cartOf = (totalPoysha: number) => ({
  ...fromServerCart(serverCart([cartItem({ lineTotalPoysha: totalPoysha })])),
  mode: 'guest' as const,
});
const READY = {
  cart: cartOf(250_000),
  details: guestDetails({ email: 'guest@example.com' }),
  quote: { ok: true as const, quote: quote() },
  slots: { ok: true as const, slots: [slot()] },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getGuestCheckout).mockResolvedValue(READY);
  vi.mocked(getPaymentOffer).mockResolvedValue({
    methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
    onlineRange: null,
  });
});

describe('GuestCheckout', () => {
  it('first asks who takes the order, offering an account without asking for one', async () => {
    vi.mocked(getGuestCheckout).mockResolvedValue({
      ...READY,
      details: null,
      quote: null,
      slots: null,
    });
    await show();

    expect(screen.getByLabelText('Mobile number')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Sign in' })[0]).toHaveAttribute(
      'href',
      '/en/sign-in?next=%2Fcheckout',
    );
    expect(screen.queryByRole('heading', { name: 'Payment' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });

  it('then shows the saved details, the delivery times, payment and a ready button', async () => {
    await show();

    expect(screen.getByText('Test Guest')).toBeInTheDocument();
    expect(screen.getByText('House 12, Road 4, Savar, Dhaka')).toBeInTheDocument();
    expect(screen.getByText('guest@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change' })).toHaveAttribute(
      'href',
      '/en/checkout?edit=details',
    );
    expect(screen.getByRole('radio', { name: /No preferred time/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Cash on delivery/ })).toBeChecked();
    expect(screen.getByLabelText('Note for the delivery (optional)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place order' })).toBeEnabled();
  });

  it('opens the details to change, and takes no order meanwhile', async () => {
    await show(true);
    expect(screen.getByLabelText('Mobile number')).toHaveValue('01712345678');
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });

  it('counts the delivery charge towards the ৳3,000 a guest may owe in cash', async () => {
    vi.mocked(getGuestCheckout).mockResolvedValue({ ...READY, cart: cartOf(294_000) });
    const { unmount } = await show();
    expect(screen.getByRole('radio', { name: /^Cash on delivery/ })).toBeInTheDocument();
    unmount();

    vi.mocked(getGuestCheckout).mockResolvedValue({ ...READY, cart: cartOf(294_001) });
    await show();
    expect(screen.queryByRole('radio', { name: /^Cash on delivery/ })).not.toBeInTheDocument();
    expect(
      screen.getByText('Without an account, cash on delivery is for orders up to ৳3,000.00.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place order and pay online' })).toBeEnabled();
    const form = document.getElementById('place-order') as HTMLFormElement;
    expect(new FormData(form).get('paymentMethod')).toBe('SSLCOMMERZ');
  });

  it('sends a large order to an account when there is no paying online', async () => {
    vi.mocked(getGuestCheckout).mockResolvedValue({ ...READY, cart: cartOf(294_001) });
    vi.mocked(getPaymentOffer).mockResolvedValue({
      methods: ['CASH_ON_DELIVERY'],
      onlineRange: null,
    });
    await show();
    expect(screen.getByRole('alert')).toHaveTextContent('Sign in to order it');
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });

  it('has nothing to check out for an empty cart', async () => {
    vi.mocked(getGuestCheckout).mockResolvedValue({ ...READY, cart: emptyCart('guest') });
    await show();
    expect(screen.getByText(/Your cart is empty/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Place order' })).not.toBeInTheDocument();
  });
});
