import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Order } from '../../../../../lib/checkout/api';
import { order } from '../../../../../test/checkout';
import { guestOrder } from '../../../../../test/guest';

const REDIRECTED = new Error('NEXT_REDIRECT');

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));
vi.mock('../../../../../i18n/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../i18n/navigation')>()),
  redirect: vi.fn(() => {
    throw REDIRECTED;
  }),
}));
vi.mock('../../../../../lib/auth/session', () => ({ getCurrentUser: vi.fn() }));
vi.mock('../../../../../lib/payments/findOrder', () => ({ findOrderByNumber: vi.fn() }));
vi.mock('../../../../../lib/guest/findOrder', () => ({
  findGuestOrder: vi.fn(),
  lastOrderProof: vi.fn(),
}));
vi.mock('../../../../../lib/guest/actions', () => ({}));
vi.mock('../../../../../lib/payments/actions', () => ({}));
vi.mock('../../../../../lib/payments/methods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../lib/payments/methods')>()),
  getPaymentOffer: vi.fn(),
}));

const { default: PaymentResultPage } = await import('../page');
const { getCurrentUser } = await import('../../../../../lib/auth/session');
const { getPaymentOffer } = await import('../../../../../lib/payments/methods');
const { findOrderByNumber } = await import('../../../../../lib/payments/findOrder');
const { findGuestOrder, lastOrderProof } = await import('../../../../../lib/guest/findOrder');
const { redirect } = await import('../../../../../i18n/navigation');
const { OnlinePayPanel } = await import('../../../../../components/payments/OnlinePayPanel');

const { RefundNotice } = await import('../../../../../components/payments/RefundNotice');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const elementsOf = (node: ReactNode): AnyElement[] => {
  if (Array.isArray(node)) return node.flatMap(elementsOf);
  if (!isValidElement(node)) return [];
  const element = node as AnyElement;
  return [element, ...elementsOf(element.props.children)];
};
const textOf = (tree: AnyElement[]): string =>
  tree
    .flatMap((element) => [element.props.children].flat())
    .filter((child) => typeof child === 'string')
    .join('|');
const render = async (search: Record<string, string>) =>
  elementsOf(
    await PaymentResultPage({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve(search),
    }),
  );
const USER = { id: 'u1', email: 'a@b.co', phoneVerified: false, role: 'CUSTOMER', createdAt: '' };
const WAITING = order({ id: 'order-7', orderNumber: 'BB-7', paymentMethod: 'SSLCOMMERZ' });
const panelOf = (tree: AnyElement[]) => tree.find((el) => el.type === OnlinePayPanel)?.props;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue(USER);
  vi.mocked(lastOrderProof).mockResolvedValue(null);
  vi.mocked(findOrderByNumber).mockResolvedValue(WAITING);
  vi.mocked(getPaymentOffer).mockResolvedValue({
    methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
    onlineRange: null,
  });
});

describe('payment result page', () => {
  it('sends a visitor who is not signed in to sign in, and back to this result', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await expect(render({ order: 'BB-7', outcome: 'paid' })).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith({
      href: {
        pathname: '/sign-in',
        query: { next: '/checkout/payment-result?order=BB-7&outcome=paid' },
      },
      locale: 'en',
    });
  });

  it('says the payment arrived and links to the order', async () => {
    vi.mocked(findOrderByNumber).mockResolvedValue(
      order({ ...WAITING, paymentStatus: 'PAID', status: 'CONFIRMED' }),
    );
    const tree = await render({ order: 'BB-7', outcome: 'paid' });

    expect(findOrderByNumber).toHaveBeenCalledWith('BB-7');
    expect(textOf(tree)).toContain('t:paid.heading');
    expect(textOf(tree)).toContain('t:paid.body');
    expect(textOf(tree)).toContain('BB-7');
    expect(tree.some((el) => el.props.href === '/account/orders/order-7')).toBe(true);
    expect(panelOf(tree)?.offer).toBeNull();
  });

  it('does not say a paid order is being packed while its payment is checked', async () => {
    const held = order({ ...WAITING, status: 'CONFIRMED', paymentHeld: true });
    vi.mocked(findOrderByNumber).mockResolvedValue(held);
    const text = textOf(await render({ order: 'BB-7', outcome: 'paid' }));

    expect(text).toContain('t:paid.heading');
    expect(text).toContain('t:paid.checking');
    expect(text).not.toContain('t:paid.body');
  });

  it('offers another try or cash after a failed or cancelled attempt', async () => {
    for (const outcome of ['failed', 'cancelled']) {
      const tree = await render({ order: 'BB-7', outcome });
      expect(textOf(tree)).toContain(`t:${outcome}.body`);
      expect(panelOf(tree)).toEqual({ orderId: 'order-7', totalPoysha: 256000, offer: 'waiting' });
    }
  });

  it('says a cash order is still the cash order it was, and offers another try', async () => {
    vi.mocked(findOrderByNumber).mockResolvedValue(order({ id: 'order-7', orderNumber: 'BB-7' }));
    for (const outcome of ['failed', 'cancelled']) {
      const tree = await render({ order: 'BB-7', outcome });
      expect(textOf(tree)).toContain(`t:${outcome}.cashBody`);
      expect(textOf(tree)).not.toContain(`t:${outcome}.body`);
      expect(panelOf(tree)?.offer).toBe('insteadOfCash');
    }
    const pending = await render({ order: 'BB-7', outcome: 'pending' });
    expect(textOf(pending)).toContain('t:pending.body');
    expect(panelOf(pending)?.offer).toBeNull();
  });

  it('does not say it failed when the money came after the rider set out', async () => {
    const onTheWay = { id: 'order-7', orderNumber: 'BB-7', status: 'DISPATCHED' } as const;
    vi.mocked(findOrderByNumber).mockResolvedValue(
      order({ ...onTheWay, refundOnItsWayPoysha: 256000 }),
    );
    const late = await render({ order: 'BB-7', outcome: 'failed' });
    expect(textOf(late)).toContain('t:late.heading');
    expect(textOf(late)).toContain('t:late.body');
    expect(textOf(late)).not.toContain('t:failed');
    expect(panelOf(late)?.offer).toBeNull();

    vi.mocked(findOrderByNumber).mockResolvedValue(order({ ...onTheWay, refundOnItsWayPoysha: 0 }));
    const failed = await render({ order: 'BB-7', outcome: 'failed' });
    expect(textOf(failed)).toContain('t:failed.heading');
    expect(textOf(failed)).toContain('t:failed.cashBody');
  });

  it('never offers another try while the provider is still deciding', async () => {
    const tree = await render({ order: 'BB-7', outcome: 'pending' });
    expect(textOf(tree)).toContain('t:pending.heading');
    expect(panelOf(tree)?.offer).toBeNull();
  });

  it('offers no retry once the order no longer waits, whatever the word says', async () => {
    vi.mocked(findOrderByNumber).mockResolvedValue(order({ ...WAITING, status: 'CANCELLED' }));
    const tree = await render({ order: 'BB-7', outcome: 'failed' });
    expect(panelOf(tree)?.offer).toBeNull();
  });

  it('says the refund is on its way when the order was cancelled after it was paid', async () => {
    const shown = async (paymentStatus: 'PAID' | 'PENDING', refund: Partial<Order> = {}) => {
      vi.mocked(findOrderByNumber).mockResolvedValue(
        order({ ...WAITING, status: 'CANCELLED', paymentStatus, ...refund }),
      );
      const tree = await render({ order: 'BB-7', outcome: 'failed' });
      return tree.find((el) => el.type === RefundNotice)?.props.refund;
    };
    await expect(shown('PAID')).resolves.toEqual({ poysha: null, cancelled: true });
    await expect(shown('PENDING', { refundOnItsWayPoysha: 256000 })).resolves.toEqual({
      poysha: 256000,
      cancelled: true,
    });
    await expect(shown('PENDING', { refundOnItsWayPoysha: 0 })).resolves.toBeNull();
  });

  it('reads an unknown outcome as failed, never as paid', async () => {
    const tree = await render({ order: 'BB-7', outcome: 'PAID' });
    expect(textOf(tree)).toContain('t:failed.heading');
  });

  it('points to the orders when it cannot tell which order this was', async () => {
    vi.mocked(findOrderByNumber).mockResolvedValue(null);
    let tree = await render({ order: 'BB-404', outcome: 'failed' });
    expect(textOf(tree)).toContain('t:noOrder');
    expect(tree.some((el) => el.props.href === '/account/orders')).toBe(true);
    expect(panelOf(tree)).toBeUndefined();

    vi.mocked(findOrderByNumber).mockClear();
    tree = await render({ outcome: 'failed' });
    expect(findOrderByNumber).not.toHaveBeenCalled();
    expect(textOf(tree)).toContain('t:noOrder');
  });

  describe('for an order placed without an account', () => {
    const PROOF = { orderNumber: 'BB-9', phone: '01712345678' };
    const UNPAID = guestOrder({ orderNumber: 'BB-9', paymentMethod: 'SSLCOMMERZ' });
    const linkOf = (tree: AnyElement[]) =>
      tree.map((el) => el.props.href).find((href) => typeof href === 'string');

    beforeEach(() => {
      vi.mocked(getCurrentUser).mockResolvedValue(null);
      vi.mocked(lastOrderProof).mockResolvedValue(PROOF);
      vi.mocked(findGuestOrder).mockResolvedValue({ ok: true, order: UNPAID, proof: PROOF });
    });

    it('shows the one this browser remembers, without asking anybody to sign in', async () => {
      const tree = await render({ order: 'BB-9', outcome: 'paid' });

      expect(redirect).not.toHaveBeenCalled();
      expect(findGuestOrder).toHaveBeenCalledWith(PROOF);
      expect(textOf(tree)).toContain('t:paid.heading');
      expect(linkOf(tree)).toBe('/track-order');
    });

    it.each(['failed', 'cancelled'] as const)(
      'offers another try after a %s payment, and never cash, which a guest cannot switch to',
      async (outcome) => {
        const tree = await render({ order: 'BB-9', outcome });

        expect(textOf(tree)).toContain(`t:${outcome}.guestBody`);
        expect(panelOf(tree)).toMatchObject({ orderId: null, offer: 'waiting' });
      },
    );

    it('asks to sign in when the payment is for some other order', async () => {
      await expect(render({ order: 'BB-10', outcome: 'paid' })).rejects.toBe(REDIRECTED);
      expect(findGuestOrder).not.toHaveBeenCalled();
    });

    it('asks to sign in when the remembered order cannot be read', async () => {
      vi.mocked(findGuestOrder).mockResolvedValue({ ok: false, error: 'unavailable' });
      await expect(render({ order: 'BB-9', outcome: 'paid' })).rejects.toBe(REDIRECTED);
    });
  });
});
