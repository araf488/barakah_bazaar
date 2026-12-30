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

const { default: OrderPayPage } = await import('../page');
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
const params = () => ({ params: Promise.resolve({ locale: 'en', id: 'order-1' }) });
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

describe('order payment page', () => {
  const online = { paymentMethod: 'SSLCOMMERZ' } as const;
  const panelOf = (tree: AnyElement[]) =>
    tree.find((element) => element.type === OnlinePayPanel)?.props;

  it('sends a visitor who is not signed in to sign in, and back to this payment', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await expect(OrderPayPage(params())).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith({
      href: { pathname: '/sign-in', query: { next: '/checkout/pay/order-1' } },
      locale: 'en',
    });
  });

  it('is a 404 for an order that is not theirs', async () => {
    vi.mocked(getOrder).mockResolvedValue(null);
    await expect(OrderPayPage(params())).rejects.toBe(NOT_FOUND);
  });

  it('offers to pay an unpaid online order, beside what it is for', async () => {
    const waiting = order(online);
    vi.mocked(getOrder).mockResolvedValue(waiting);
    const page = await OrderPayPage(params());
    const tree = elementsOf(page);

    expect(panelOf(tree)).toEqual({ orderId: 'order-1', totalPoysha: 256000, offer: 'waiting' });
    expect(tree.find((element) => element.type === OrderItems)?.props.items).toBe(waiting.items);
    expect(tree.find((element) => element.type === OrderTotals)?.props.order).toBe(waiting);
    expect(textOf(page)).toContain('BB-20261119-0001');
    expect(textOf(page)).not.toContain('t:checkout.placed.payOnDelivery');
    expect(tree.map((element) => element.props.href)).toContain('/account/orders/order-1');
  });

  it('offers to pay a cash order online, as its email said', async () => {
    const page = await OrderPayPage(params());

    expect(panelOf(elementsOf(page))?.offer).toBe('insteadOfCash');
    expect(textOf(page)).not.toContain('t:checkout.placed.payOnDelivery');
  });

  it('says to pay in cash when the shop no longer takes online payments', async () => {
    vi.mocked(getPaymentOffer).mockResolvedValue({
      methods: ['CASH_ON_DELIVERY'],
      onlineRange: null,
    });
    const page = await OrderPayPage(params());

    expect(panelOf(elementsOf(page))?.offer).toBeNull();
    expect(textOf(page)).toContain('t:checkout.placed.payOnDelivery');
  });

  it.each([
    [
      'was paid already',
      { ...online, status: 'CONFIRMED', paymentStatus: 'PAID' },
      't:payment.paidOnline',
    ],
    ['was cancelled', { ...online, status: 'CANCELLED' }, 't:payment.errors.notPayable'],
    [
      'is with the rider, to be paid in cash',
      { status: 'DISPATCHED' },
      't:checkout.placed.payOnDelivery:{"total":"৳2,560.00"}',
    ],
    [
      'was paid in cash',
      { status: 'DELIVERED', paymentStatus: 'PAID' },
      't:payment.errors.alreadyPaid',
    ],
  ] as const)('says why there is nothing to pay when the order %s', async (_why, changes, line) => {
    vi.mocked(getOrder).mockResolvedValue(order(changes));
    const page = await OrderPayPage(params());

    expect(panelOf(elementsOf(page))?.offer).toBeNull();
    expect(textOf(page)).toContain(line);
  });
});
