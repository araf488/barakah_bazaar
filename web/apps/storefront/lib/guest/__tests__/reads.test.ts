import { beforeEach, describe, expect, it, vi } from 'vitest';

import { quote, slot } from '../../../test/checkout';
import { fakeJar } from '../../../test/cookieJar';
import { guestDetails, guestOrder } from '../../../test/guest';
import { emptyCart, fromServerCart } from '../../cart/view';
import { cartItem, serverCart } from '../../../test/cart';
import { serializeGuestDetails } from '../details';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('../../cart/getCart', () => ({ getCart: vi.fn() }));
vi.mock('../api', () => ({ guestApi: { quote: vi.fn(), slots: vi.fn(), find: vi.fn() } }));

const { visitorCaller } = await import('../caller');
const { getGuestCheckout, guestBlocker } = await import('../getGuestCheckout');
const { findGuestOrder, lastOrderProof, trackableOrder } = await import('../findOrder');
const { guestApi } = await import('../api');
const { getCart } = await import('../../cart/getCart');
const { cookies, headers } = await import('next/headers');

const CART = { ...fromServerCart(serverCart()), mode: 'guest' as const };
const LINES = [{ variantId: 'v-500', quantity: 2 }];
const CALLER = { deviceId: 'dev-1', userAgent: 'UA', clientIp: '203.0.113.7' };
const COOKIES = {
  bb_device: 'dev-1',
  bb_session: 'at',
  bb_guest_cart: JSON.stringify([{ s: 'ajwa-dates', v: 'v-500', q: 2 }]),
  bb_guest_details: serializeGuestDetails(guestDetails()),
  bb_last_order: 'BB-1|01712345678',
};
const useCookies = (values: Record<string, string>) =>
  vi.mocked(cookies).mockResolvedValue(fakeJar(values) as never);

beforeEach(() => {
  vi.clearAllMocks();
  useCookies(COOKIES);
  vi.mocked(headers).mockResolvedValue(
    new Headers({ 'user-agent': 'UA', 'x-forwarded-for': '203.0.113.7' }) as never,
  );
  vi.mocked(getCart).mockResolvedValue(CART);
  vi.mocked(guestApi.quote).mockResolvedValue({ ok: true, data: quote() });
  vi.mocked(guestApi.slots).mockResolvedValue({ ok: true, data: [slot()] });
});

describe('visitorCaller', () => {
  it('is the browser and its address, without any session', async () => {
    await expect(visitorCaller()).resolves.toEqual(CALLER);
  });

  it('works before the browser has a device id', async () => {
    useCookies({});
    await expect(visitorCaller()).resolves.toMatchObject({ deviceId: '' });
  });
});

describe('getGuestCheckout', () => {
  it('prices delivery and finds the windows for the basket and the saved place', async () => {
    await expect(getGuestCheckout()).resolves.toEqual({
      cart: CART,
      details: guestDetails(),
      quote: { ok: true, quote: quote() },
      slots: { ok: true, slots: [slot()] },
    });
    expect(guestApi.quote).toHaveBeenCalledWith(CALLER, LINES, guestDetails());
    expect(guestApi.slots).toHaveBeenCalledWith(CALLER, LINES, guestDetails());
  });

  it('asks nothing before the details are saved', async () => {
    useCookies({ ...COOKIES, bb_guest_details: '' });
    await expect(getGuestCheckout()).resolves.toEqual({
      cart: CART,
      details: null,
      quote: null,
      slots: null,
    });
    expect(guestApi.quote).not.toHaveBeenCalled();
  });

  it('asks nothing for an empty basket', async () => {
    vi.mocked(getCart).mockResolvedValue(emptyCart('guest'));
    await getGuestCheckout();
    expect(guestApi.slots).not.toHaveBeenCalled();
  });

  it('says why a place cannot be served', async () => {
    const refused = {
      ok: false as const,
      status: 422,
      message: 'Delivery is not available to that address yet.',
    };
    vi.mocked(guestApi.quote).mockResolvedValue(refused);
    vi.mocked(guestApi.slots).mockResolvedValue({ ok: false, status: 503, message: null });
    await expect(getGuestCheckout()).resolves.toMatchObject({
      quote: { ok: false, error: 'noZone' },
      slots: { ok: false, error: 'unavailable' },
    });
  });
});

describe('guestBlocker', () => {
  const READY = {
    cart: CART,
    details: guestDetails(),
    quote: { ok: true as const, quote: quote() },
    slots: { ok: true as const, slots: [] },
  };
  const short = {
    ...fromServerCart(serverCart([cartItem({ exceedsStock: true })])),
    mode: 'guest' as const,
  };

  it('lets a complete order through', () => {
    expect(guestBlocker(READY, true)).toBeNull();
  });

  it.each([
    ['noDetails', { details: null }, true],
    ['noZone', { quote: { ok: false as const, error: 'noZone' as const } }, true],
    ['keepCold', { slots: { ok: false as const, error: 'keepCold' as const } }, true],
    ['stock', { cart: short }, true],
    ['cashTooLarge', {}, false],
  ])('stops at %s', (error, change, payable) => {
    expect(guestBlocker({ ...READY, ...change }, payable)).toBe(error);
  });
});

describe('findGuestOrder', () => {
  const PROOF = { orderNumber: 'BB-1', phone: '01712345678' };

  it('finds the order this browser remembers', async () => {
    vi.mocked(guestApi.find).mockResolvedValue({ ok: true, data: guestOrder() });
    const proof = await lastOrderProof();
    expect(proof).toEqual(PROOF);
    await expect(findGuestOrder(proof!)).resolves.toEqual({
      ok: true,
      order: guestOrder(),
      proof: PROOF,
    });
    expect(guestApi.find).toHaveBeenCalledWith(CALLER, PROOF);
  });

  it.each([
    [404, 'notFound'],
    [429, 'tooFast'],
    [503, 'unavailable'],
    [0, 'unavailable'],
  ])('reads a %i as %s', async (status, error) => {
    vi.mocked(guestApi.find).mockResolvedValue({ ok: false, status, message: null });
    await expect(findGuestOrder(PROOF)).resolves.toEqual({ ok: false, error });
  });

  it('gives the timeline each step, and no words of staff', () => {
    expect(
      trackableOrder(
        guestOrder({
          status: 'CONFIRMED',
          events: [
            { toStatus: 'PLACED', createdAt: '2026-12-31T08:00:00Z' },
            { toStatus: 'CONFIRMED', createdAt: '2026-12-31T09:00:00Z' },
          ],
        }),
      ),
    ).toEqual({
      status: 'CONFIRMED',
      placedAt: '2026-11-19T10:00:00Z',
      events: [
        { fromStatus: null, toStatus: 'PLACED', note: null, createdAt: '2026-12-31T08:00:00Z' },
        { fromStatus: null, toStatus: 'CONFIRMED', note: null, createdAt: '2026-12-31T09:00:00Z' },
      ],
    });
  });
});
