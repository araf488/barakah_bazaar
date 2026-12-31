import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { guestOrder } from '../../../../test/guest';

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `t:${key}`),
}));
vi.mock('../../../../lib/guest/findOrder', () => ({
  findGuestOrder: vi.fn(),
  lastOrderProof: vi.fn(),
}));
vi.mock('../../../../lib/guest/actions', () => ({}));
vi.mock('../../../../lib/payments/actions', () => ({}));
vi.mock('../../../../lib/payments/payOffer', () => ({ payOfferFor: vi.fn() }));

const { default: TrackOrderPage, generateMetadata } = await import('../page');
const { findGuestOrder, lastOrderProof } = await import('../../../../lib/guest/findOrder');
const { payOfferFor } = await import('../../../../lib/payments/payOffer');
const { GuestOrderView } = await import('../../../../components/track/GuestOrderView');
const { TrackOrderForm } = await import('../../../../components/track/TrackOrderForm');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const elementsOf = (node: ReactNode): AnyElement[] => {
  if (Array.isArray(node)) return node.flatMap(elementsOf);
  if (!isValidElement(node)) return [];
  const element = node as AnyElement;
  return [element, ...elementsOf(element.props.children)];
};
const params = Promise.resolve({ locale: 'en' });
const render = async (search: Record<string, string> = {}) =>
  elementsOf(await TrackOrderPage({ params, searchParams: Promise.resolve(search) }));
const propsOf = (tree: AnyElement[], type: unknown) => tree.find((el) => el.type === type)?.props;

const PROOF = { orderNumber: 'BB-1', phone: '01712345678' };
const ORDER = guestOrder({ orderNumber: 'BB-1' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(lastOrderProof).mockResolvedValue(PROOF);
  vi.mocked(findGuestOrder).mockResolvedValue({ ok: true, order: ORDER, proof: PROOF });
  vi.mocked(payOfferFor).mockResolvedValue('insteadOfCash');
});

describe('track order page', () => {
  it('asks for the number and phone when this browser remembers no order', async () => {
    vi.mocked(lastOrderProof).mockResolvedValue(null);
    const tree = await render();

    expect(propsOf(tree, TrackOrderForm)).toEqual({
      orderNumber: '',
      phone: '',
      initialError: null,
    });
    expect(findGuestOrder).not.toHaveBeenCalled();
    expect(tree.map((el) => el.props.href)).toContain('/account/orders');
  });

  it('shows the remembered order with one look-up', async () => {
    const tree = await render();
    expect(findGuestOrder).toHaveBeenCalledTimes(1);
    expect(propsOf(tree, GuestOrderView)).toEqual({
      order: ORDER,
      justPlaced: false,
      offer: 'insteadOfCash',
      paymentError: null,
    });
  });

  it('knows an order that has only just been placed, and why its payment did not open', async () => {
    const tree = await render({ placed: '1', payment: 'gateway' });
    expect(propsOf(tree, GuestOrderView)).toMatchObject({
      justPlaced: true,
      paymentError: 'gateway',
    });
    expect(propsOf(await render({ payment: '<script>' }), GuestOrderView)).toMatchObject({
      paymentError: null,
    });
  });

  it('fills in the number a message linked to, and still asks for the phone', async () => {
    const tree = await render({ order: 'bb-2' });
    expect(findGuestOrder).not.toHaveBeenCalled();
    expect(propsOf(tree, TrackOrderForm)).toMatchObject({ orderNumber: 'BB-2', phone: '' });
  });

  it('opens a link to the order it remembers', async () => {
    expect(propsOf(await render({ order: 'BB-1' }), GuestOrderView)).toBeDefined();
  });

  it('says what went wrong beside what was typed', async () => {
    vi.mocked(findGuestOrder).mockResolvedValue({ ok: false, error: 'notFound' });
    expect(propsOf(await render(), TrackOrderForm)).toEqual({
      orderNumber: 'BB-1',
      phone: '01712345678',
      initialError: 'notFound',
    });
  });

  it('ignores a number that cannot be one', async () => {
    vi.mocked(lastOrderProof).mockResolvedValue(null);
    const tree = await render({ order: '"><script>' });
    expect(propsOf(tree, TrackOrderForm)).toMatchObject({ orderNumber: '' });
  });

  it('stays out of search results', async () => {
    await expect(
      generateMetadata({ params, searchParams: Promise.resolve({}) }),
    ).resolves.toMatchObject({ robots: { index: false, follow: false } });
  });
});
