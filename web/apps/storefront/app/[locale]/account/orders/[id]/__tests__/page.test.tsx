import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Order } from '../../../../../../lib/checkout/api';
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
vi.mock('../../../../../../lib/orders/actions', () => ({}));
vi.mock('../../../../../../lib/payments/actions', () => ({}));
vi.mock('../../../../../../lib/payments/methods', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../../lib/payments/methods')>()),
  getPaymentOffer: vi.fn(),
}));

const { default: OrderPage } = await import('../page');
const { getCurrentUser } = await import('../../../../../../lib/auth/session');
const { getPaymentOffer } = await import('../../../../../../lib/payments/methods');
const { getOrder } = await import('../../../../../../lib/checkout/getOrder');
const { redirect } = await import('../../../../../../i18n/navigation');
const { CancelOrder } = await import('../../../../../../components/orders/CancelOrder');
const { OrderAgain } = await import('../../../../../../components/orders/OrderAgain');
const { OnlinePayPanel } = await import('../../../../../../components/payments/OnlinePayPanel');
const { RefundNotice } = await import('../../../../../../components/payments/RefundNotice');
const { PaymentCheckNotice } =
  await import('../../../../../../components/payments/PaymentCheckNotice');
const { OrderTimeline } = await import('../../../../../../components/orders/OrderTimeline');
const { OrderItems, OrderTotals } =
  await import('../../../../../../components/orders/OrderContents');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;

const SERVER_PARTS = new Set(['DeliveryCard', 'PaymentCard']);
const elementsOf = async (node: ReactNode): Promise<AnyElement[]> => {
  if (Array.isArray(node)) return (await Promise.all(node.map(elementsOf))).flat();
  if (!isValidElement(node)) return [];
  const element = node as AnyElement;
  const type = element.type as { name?: string } & ((props: unknown) => Promise<ReactNode>);
  if (typeof type === 'function' && SERVER_PARTS.has(type.name ?? '')) {
    return [element, ...(await elementsOf(await type(element.props)))];
  }
  return [element, ...(await elementsOf(element.props.children))];
};
const textOf = (tree: AnyElement[]): string =>
  tree
    .flatMap((element) => [element.props.children].flat())
    .filter((child) => typeof child === 'string')
    .join('|');
const render = async (locale = 'en') =>
  elementsOf(await OrderPage({ params: Promise.resolve({ locale, id: 'order-1' }) }));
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

describe('order page', () => {
  it('sends a visitor who is not signed in to sign in, and back to this order', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await expect(render()).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith({
      href: { pathname: '/sign-in', query: { next: '/account/orders/order-1' } },
      locale: 'en',
    });
  });

  it('is a 404 for an order that is not theirs or is gone', async () => {
    vi.mocked(getOrder).mockResolvedValue(null);
    await expect(render()).rejects.toBe(NOT_FOUND);
    expect(getOrder).toHaveBeenCalledWith('order-1');
  });

  it('shows the order, its history, contents, address and payment', async () => {
    const shown = order({ customerNote: 'Ring twice' });
    vi.mocked(getOrder).mockResolvedValue(shown);
    const tree = await render();
    const text = textOf(tree);

    expect(text).toContain('BB-20261119-0001');
    expect(text).toContain('t:placedOn:{"date":"19 Nov 2026"}');
    expect(tree.find((el) => el.type === OrderTimeline)?.props.order).toBe(shown);
    expect(tree.find((el) => el.type === OrderItems)?.props.items).toBe(shown.items);
    expect(tree.find((el) => el.type === OrderTotals)?.props.order).toBe(shown);
    expect(text).toContain('House 12, Road 4, Banani, Gulshan, Dhaka 1213');
    expect(text).toContain('Ring twice');
    expect(text).toContain('t:paymentMethod.CASH_ON_DELIVERY');
    expect(text).toContain('t:paymentStatus.PENDING');
    expect(tree.some((el) => el.props.href === '/account/orders')).toBe(true);
  });

  it('offers to order the same products again', async () => {
    const placed = order({ status: 'DELIVERED' });
    vi.mocked(getOrder).mockResolvedValue(placed);

    const again = (await render()).find((el) => el.type === OrderAgain);
    expect(again?.props).toEqual({ orderId: 'order-1', lineCount: placed.items.length });
  });

  it('hands the cancel control what the API says about cancelling', async () => {
    vi.mocked(getOrder).mockResolvedValue(order({ status: 'PICKING', canCancel: false }));
    const cancel = (await render()).find((el) => el.type === CancelOrder);
    expect(cancel?.props).toEqual({
      orderId: 'order-1',
      orderNumber: 'BB-20261119-0001',
      canCancel: false,
    });
  });

  it.each([true, false])('passes on whether the payment is being checked (%s)', async (held) => {
    vi.mocked(getOrder).mockResolvedValue(order({ status: 'CONFIRMED', paymentHeld: held }));
    const notice = (await render()).find((el) => el.type === PaymentCheckNotice);
    expect(notice?.props).toEqual({ held });
  });

  it('leaves the note out when there is none', async () => {
    expect(textOf(await render())).not.toContain('t:note');
  });

  it('offers to pay an online order that still waits for its money', async () => {
    vi.mocked(getOrder).mockResolvedValue(order({ paymentMethod: 'SSLCOMMERZ' }));
    const panel = (await render()).find((el) => el.type === OnlinePayPanel);
    expect(panel?.props).toEqual({ orderId: 'order-1', totalPoysha: 256000, offer: 'waiting' });
  });

  it('lets a cash order be paid online until the rider sets out', async () => {
    const offerWhile = async (status: Order['status']) => {
      vi.mocked(getOrder).mockResolvedValue(order({ status }));
      return (await render()).find((el) => el.type === OnlinePayPanel)?.props.offer;
    };
    await expect(offerWhile('PLACED')).resolves.toBe('insteadOfCash');
    await expect(offerWhile('PICKING')).resolves.toBe('insteadOfCash');
    await expect(offerWhile('DISPATCHED')).resolves.toBeNull();
  });

  it('offers no online payment while the shop takes cash alone, or for a paid order', async () => {
    vi.mocked(getPaymentOffer).mockResolvedValue({
      methods: ['CASH_ON_DELIVERY'],
      onlineRange: null,
    });
    let panel = (await render()).find((el) => el.type === OnlinePayPanel);
    expect(panel?.props.offer).toBeNull();

    vi.mocked(getOrder).mockResolvedValue(
      order({ paymentMethod: 'SSLCOMMERZ', paymentStatus: 'PAID', status: 'CONFIRMED' }),
    );
    panel = (await render()).find((el) => el.type === OnlinePayPanel);
    expect(panel?.props.offer).toBeNull();
  });

  const noticeOf = (tree: Awaited<ReturnType<typeof render>>) =>
    tree.find((el) => el.type === RefundNotice)?.props.refund;

  it('says a refund is on its way until the API calls the order refunded', async () => {
    const cancelled = { paymentMethod: 'SSLCOMMERZ', status: 'CANCELLED' } as const;
    vi.mocked(getOrder).mockResolvedValue(order({ ...cancelled, paymentStatus: 'PAID' }));
    let tree = await render();
    expect(noticeOf(tree)).toEqual({ poysha: null, cancelled: true });
    expect(textOf(tree)).toContain('t:paymentMethod.SSLCOMMERZ');
    expect(textOf(tree)).toContain('t:paymentStatus.REFUND_ON_ITS_WAY');
    expect(textOf(tree)).not.toContain('t:paymentStatus.PAID');

    vi.mocked(getOrder).mockResolvedValue(order({ ...cancelled, paymentStatus: 'REFUNDED' }));
    tree = await render();
    expect(noticeOf(tree)).toBeNull();
    expect(textOf(tree)).toContain('t:paymentStatus.REFUNDED');
  });

  it('says money that came in after the cancellation is going back, though never marked paid', async () => {
    vi.mocked(getOrder).mockResolvedValue(
      order({ paymentMethod: 'SSLCOMMERZ', status: 'CANCELLED', refundOnItsWayPoysha: 256000 }),
    );
    const tree = await render();
    expect(noticeOf(tree)).toEqual({ poysha: 256000, cancelled: true });
    expect(textOf(tree)).toContain('t:paymentStatus.REFUND_ON_ITS_WAY');
    expect(textOf(tree)).not.toContain('t:paymentStatus.PENDING');
  });

  it('says so for part of a delivered order, which is still paid', async () => {
    vi.mocked(getOrder).mockResolvedValue(
      order({
        paymentMethod: 'SSLCOMMERZ',
        status: 'DELIVERED',
        paymentStatus: 'PAID',
        refundOnItsWayPoysha: 10000,
      }),
    );
    const tree = await render();
    expect(noticeOf(tree)).toEqual({ poysha: 10000, cancelled: false });
    expect(textOf(tree)).toContain('t:paymentStatus.PAID');
  });

  it('leads a delivered order to reviewing its products', async () => {
    vi.mocked(getOrder).mockResolvedValue(order({ status: 'DELIVERED' }));

    const link = (await render()).find((el) => el.props.href === '/account/reviews');

    expect(link?.props.children).toBe('t:detail.reviewItems');
  });

  it('offers no review before the order is delivered', async () => {
    vi.mocked(getOrder).mockResolvedValue(order({ status: 'DISPATCHED' }));

    expect((await render()).some((el) => el.props.href === '/account/reviews')).toBe(false);
  });
});
