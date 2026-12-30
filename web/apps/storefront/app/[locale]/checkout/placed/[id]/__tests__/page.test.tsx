import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { order } from '../../../../../../test/checkout';

const REDIRECTED = new Error('NEXT_REDIRECT');
const NOT_FOUND = new Error('NEXT_NOT_FOUND');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));
vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(
    async () => (key: string, values?: Record<string, string>) =>
      values ? `t:${key}:${JSON.stringify(values)}` : `t:${key}`,
  ),
}));
vi.mock('../../../../../../i18n/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../../i18n/navigation')>()),
  redirect: vi.fn(() => {
    throw REDIRECTED;
  }),
}));
vi.mock('../../../../../../lib/auth/session', () => ({ getCurrentUser: vi.fn() }));
vi.mock('../../../../../../lib/checkout/getOrder', () => ({ getOrder: vi.fn() }));
vi.mock('../../../../../../lib/payments/actions', () => ({}));
vi.mock('../../../../../../lib/payments/methods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../../lib/payments/methods')>()),
  getPaymentOffer: vi.fn(),
}));

const { default: OrderPlacedPage } = await import('../page');
const { OrderItems, OrderTotals } =
  await import('../../../../../../components/orders/OrderContents');
const { OnlinePayPanel } = await import('../../../../../../components/payments/OnlinePayPanel');
const { getCurrentUser } = await import('../../../../../../lib/auth/session');
const { getPaymentOffer } = await import('../../../../../../lib/payments/methods');
const { getOrder } = await import('../../../../../../lib/checkout/getOrder');
const { redirect } = await import('../../../../../../i18n/navigation');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const elementsOf = (node: ReactNode): AnyElement[] => {
  if (Array.isArray(node)) return node.flatMap(elementsOf);
  if (!isValidElement(node)) return [];
  const element = node as AnyElement;
  return [element, ...elementsOf(element.props.children)];
};
const textOf = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return isValidElement(node) ? textOf((node as AnyElement).props.children) : '';
};
const params = (locale = 'en', search: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale, id: 'order-1' }),
  searchParams: Promise.resolve(search),
});
const USER = { id: 'u1', email: 'a@b.co', phoneVerified: false, role: 'CUSTOMER', createdAt: '' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue(USER);
  vi.mocked(getOrder).mockResolvedValue(order());
  vi.mocked(getPaymentOffer).mockResolvedValue({
    methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
    onlineRange: null,
  });
});

describe('order placed page', () => {
  it('sends a visitor who is not signed in to sign in, and back to this order', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await expect(OrderPlacedPage(params())).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith({
      href: { pathname: '/sign-in', query: { next: '/checkout/placed/order-1' } },
      locale: 'en',
    });
  });

  it('is a 404 for an order that is not theirs', async () => {
    vi.mocked(getOrder).mockResolvedValue(null);
    await expect(OrderPlacedPage(params())).rejects.toBe(NOT_FOUND);
  });

  it('shows the order number, what to pay on delivery and the address', async () => {
    const text = textOf(await OrderPlacedPage(params()));

    expect(text).toContain('BB-20261119-0001');
    expect(text).toContain('t:checkout.placed.payOnDelivery:{"total":"৳2,560.00"}');
    expect(text).toContain('House 12, Road 4, Banani, Gulshan, Dhaka 1213');
  });

  it('lists what was ordered and the amounts charged', async () => {
    const placed = order();
    vi.mocked(getOrder).mockResolvedValue(placed);
    const tree = elementsOf(await OrderPlacedPage(params()));

    expect(tree.find((element) => element.type === OrderItems)?.props.items).toBe(placed.items);
    expect(tree.find((element) => element.type === OrderTotals)?.props.order).toBe(placed);
  });

  it('shows the note only when the order has one', async () => {
    expect(textOf(await OrderPlacedPage(params()))).not.toContain('t:checkout.placed.note');

    vi.mocked(getOrder).mockResolvedValue(order({ customerNote: 'Ring twice' }));
    const text = textOf(await OrderPlacedPage(params()));
    expect(text).toContain('t:checkout.placed.note');
    expect(text).toContain('Ring twice');
  });

  it('offers to keep shopping or to follow the order', async () => {
    const hrefs = elementsOf(await OrderPlacedPage(params()))
      .map((element) => element.props.href)
      .filter(Boolean);
    expect(hrefs).toContain('/account/orders/order-1');
  });

  describe('an online order', () => {
    const panelOf = (tree: ReturnType<typeof elementsOf>) =>
      tree.find((element) => element.type === OnlinePayPanel)?.props;

    it('offers to pay while it waits, with the reason the first attempt failed', async () => {
      vi.mocked(getOrder).mockResolvedValue(order({ paymentMethod: 'SSLCOMMERZ' }));
      const tree = elementsOf(await OrderPlacedPage(params('en', { payment: 'gateway' })));

      expect(panelOf(tree)).toEqual({
        orderId: 'order-1',
        totalPoysha: 256000,
        offer: 'waiting',
        initialError: 'gateway',
      });
      expect(textOf(tree)).not.toContain('t:checkout.placed.payOnDelivery');
    });

    it('ignores a reason in the link that is not one of ours', async () => {
      vi.mocked(getOrder).mockResolvedValue(order({ paymentMethod: 'SSLCOMMERZ' }));
      const tree = elementsOf(await OrderPlacedPage(params('en', { payment: '<b>hi</b>' })));
      expect(panelOf(tree)?.initialError).toBeNull();
    });

    it('says it is paid online once it is, with nothing left to pay', async () => {
      vi.mocked(getOrder).mockResolvedValue(
        order({ paymentMethod: 'SSLCOMMERZ', paymentStatus: 'PAID', status: 'CONFIRMED' }),
      );
      const tree = elementsOf(await OrderPlacedPage(params()));

      expect(textOf(tree)).toContain('t:payment.paidOnline:{"total":"৳2,560.00"}');
      expect(panelOf(tree)?.offer).toBeNull();
    });

    it('keeps the cash line for a cash order, and lets it be paid online instead', async () => {
      const tree = elementsOf(await OrderPlacedPage(params()));
      expect(textOf(tree)).toContain('t:checkout.placed.payOnDelivery');
      expect(panelOf(tree)?.offer).toBe('insteadOfCash');
    });

    it('asks for no cash once a cash order is paid or cancelled', async () => {
      for (const changes of [
        { status: 'DELIVERED', paymentStatus: 'PAID' },
        { status: 'CANCELLED' },
      ] as const) {
        vi.mocked(getOrder).mockResolvedValue(order(changes));
        const tree = elementsOf(await OrderPlacedPage(params()));
        expect(textOf(tree)).not.toContain('t:checkout.placed.payOnDelivery');
        expect(panelOf(tree)?.offer).toBeNull();
      }
    });
  });
});
