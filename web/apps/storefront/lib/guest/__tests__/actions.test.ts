import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeJar } from '../../../test/cookieJar';
import { guestDetails, guestOrder } from '../../../test/guest';
import { parseGuestDetails, serializeGuestDetails } from '../details';

const REDIRECTED = new Error('NEXT_REDIRECT');
const AWAY = new Error('NEXT_REDIRECT_EXTERNAL');

vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn() }));
vi.mock('../../../i18n/navigation', () => ({
  redirect: vi.fn(() => {
    throw REDIRECTED;
  }),
}));
vi.mock('../../auth/caller', () => ({ callerFromAction: vi.fn() }));
vi.mock('../../payments/goToPayment', () => ({
  goToPayment: vi.fn(async () => {
    throw AWAY;
  }),
}));
vi.mock('../../payments/methods', () => ({ getPaymentOffer: vi.fn() }));
vi.mock('../../cart/getCart', () => ({ getCart: vi.fn() }));
vi.mock('../api', () => ({ guestApi: { place: vi.fn(), pay: vi.fn() } }));

const {
  forgetOrderAction,
  payGuestOrderAction,
  placeGuestOrderAction,
  saveGuestDetailsAction,
  trackOrderAction,
} = await import('../actions');
const { guestApi } = await import('../api');
const { cookies } = await import('next/headers');
const { getLocale } = await import('next-intl/server');
const { refresh, revalidatePath } = await import('next/cache');
const { redirect } = await import('../../../i18n/navigation');
const { callerFromAction } = await import('../../auth/caller');
const { goToPayment } = await import('../../payments/goToPayment');
const { getPaymentOffer } = await import('../../payments/methods');

const CALLER = { deviceId: 'd', userAgent: null };
const IDLE = { status: 'idle' } as const;
const PROOF = { orderNumber: 'BB-20261231-000042', phone: '01712345678' };
const CART = JSON.stringify([{ s: 'ajwa-dates', v: 'v-500', q: 2 }]);

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const useJar = (initial: Record<string, string>) => {
  const jar = fakeJar(initial);
  vi.mocked(cookies).mockResolvedValue(jar as never);
  return jar;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getLocale).mockResolvedValue('bn');
  vi.mocked(callerFromAction).mockResolvedValue(CALLER);
  vi.mocked(getPaymentOffer).mockResolvedValue({
    methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
    onlineRange: null,
  });
});

describe('saveGuestDetailsAction', () => {
  const TYPED = {
    recipientName: ' Test Guest ',
    phone: '০১৭১২-৩৪৫৬৭৮',
    division: 'Dhaka',
    district: 'Dhaka',
    unit: 'Savar',
    addressLine: 'House 12, Road 4',
    email: ' guest@example.com ',
    postCode: '1340',
  };

  it('keeps the details for two hours, out of reach of page script, and reopens the checkout', async () => {
    const jar = useJar({});
    await expect(saveGuestDetailsAction(IDLE, form(TYPED))).rejects.toBe(REDIRECTED);

    expect(parseGuestDetails(jar.values.get('bb_guest_details'))).toEqual({
      ...guestDetails(),
      email: 'guest@example.com',
      postCode: '1340',
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(jar.options.get('bb_guest_details')).toMatchObject({ httpOnly: true, maxAge: 7_200 });
    expect(redirect).toHaveBeenCalledWith({ href: '/checkout', locale: 'bn' });
  });

  it('gives changed details a new key, so they are a new order', async () => {
    const jar = useJar({});
    const save = async () => {
      await saveGuestDetailsAction(IDLE, form(TYPED)).catch(() => undefined);
      return parseGuestDetails(jar.values.get('bb_guest_details'))?.requestKey;
    };
    expect(await save()).not.toBe(await save());
  });

  it.each([
    ['nameMissing', { recipientName: ' ' }],
    ['phoneInvalid', { phone: '123' }],
    ['placeMissing', { unit: '' }],
    ['lineMissing', { addressLine: '' }],
    ['postCodeInvalid', { postCode: '12' }],
    ['emailInvalid', { email: 'guest@' }],
  ])('says %s and keeps nothing', async (error, wrong) => {
    const jar = useJar({});
    await expect(saveGuestDetailsAction(IDLE, form({ ...TYPED, ...wrong }))).resolves.toMatchObject(
      { status: 'error', error },
    );
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('does without an email', async () => {
    const jar = useJar({});
    await expect(saveGuestDetailsAction(IDLE, form({ ...TYPED, email: '' }))).rejects.toBe(
      REDIRECTED,
    );
    expect(parseGuestDetails(jar.values.get('bb_guest_details'))).not.toHaveProperty('email');
  });
});

describe('placeGuestOrderAction', () => {
  const READY = {
    bb_guest_cart: CART,
    bb_guest_details: serializeGuestDetails(guestDetails({ email: 'guest@example.com' })),
  };
  const placed = () =>
    vi.mocked(guestApi.place).mockResolvedValue({ ok: true, data: guestOrder() });

  it('sends the basket, the details, the choices and the total that was shown', async () => {
    useJar(READY);
    placed();
    await expect(
      placeGuestOrderAction(
        IDLE,
        form({
          slot: 'slot-morning|2026-12-31',
          customerNote: '  Ring twice  ',
          seenTotalPoysha: '256000',
        }),
      ),
    ).rejects.toBe(REDIRECTED);

    expect(guestApi.place).toHaveBeenCalledWith(CALLER, {
      ...guestDetails({ email: 'guest@example.com' }),
      lines: [{ variantId: 'v-500', quantity: 2 }],
      language: 'BN',
      paymentMethod: 'CASH_ON_DELIVERY',
      deliverySlotId: 'slot-morning',
      deliveryDate: '2026-12-31',
      customerNote: 'Ring twice',
      seenTotalPoysha: 256_000,
    });
  });

  it('then forgets the basket and the address, remembers the order, and shows it', async () => {
    const jar = useJar(READY);
    placed();
    await expect(placeGuestOrderAction(IDLE, form({ seenTotalPoysha: '256000' }))).rejects.toBe(
      REDIRECTED,
    );

    expect(Object.fromEntries(jar.values)).toEqual({
      bb_last_order: 'BB-20261231-000042|01712345678',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(redirect).toHaveBeenCalledWith({
      href: { pathname: '/track-order', query: { placed: '1' } },
      locale: 'bn',
    });
    expect(guestApi.pay).not.toHaveBeenCalled();
  });

  it('writes to an English reader in English', async () => {
    useJar(READY);
    placed();
    vi.mocked(getLocale).mockResolvedValue('en');
    await placeGuestOrderAction(IDLE, form({})).catch(() => undefined);
    expect(vi.mocked(guestApi.place).mock.calls[0]![1].language).toBe('EN');
  });

  it.each(['', 'abc', '-5', '1.5'])('reads a tampered total of "%s" as zero', async (total) => {
    useJar(READY);
    placed();
    await placeGuestOrderAction(IDLE, form({ seenTotalPoysha: total })).catch(() => undefined);
    expect(vi.mocked(guestApi.place).mock.calls[0]![1].seenTotalPoysha).toBe(0);
  });

  it.each([
    ['noDetails', { bb_guest_cart: CART }],
    ['cartEmpty', { bb_guest_details: READY.bb_guest_details }],
  ])('says %s and calls nobody', async (error, cookiesNow) => {
    useJar(cookiesNow as Record<string, string>);
    await expect(placeGuestOrderAction(IDLE, form({}))).resolves.toMatchObject({ error });
    expect(guestApi.place).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it('keeps everything when the order is refused', async () => {
    const jar = useJar(READY);
    vi.mocked(guestApi.place).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'This phone number already has 2 cash orders on the way.',
    });
    await expect(placeGuestOrderAction(IDLE, form({}))).resolves.toMatchObject({
      status: 'error',
      error: 'tooManyCashOrders',
    });
    expect(Object.fromEntries(jar.values)).toEqual(READY);
    expect(refresh).toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('reads the prices again when the total had moved', async () => {
    useJar(READY);
    vi.mocked(guestApi.place).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'Some prices have changed.',
    });
    await expect(placeGuestOrderAction(IDLE, form({}))).resolves.toMatchObject({
      error: 'totalChanged',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/[locale]/checkout', 'page');
  });

  describe('paying online', () => {
    const ONLINE = form({ paymentMethod: 'SSLCOMMERZ', seenTotalPoysha: '256000' });

    it('goes on to the payment page, with the order already remembered', async () => {
      const jar = useJar(READY);
      placed();
      vi.mocked(guestApi.pay).mockResolvedValue({
        ok: true,
        data: { redirectUrl: 'https://pay.example/1', expiresInSeconds: 1800 },
      });
      await expect(placeGuestOrderAction(IDLE, ONLINE)).rejects.toBe(AWAY);

      expect(guestApi.pay).toHaveBeenCalledWith(CALLER, PROOF);
      expect(goToPayment).toHaveBeenCalledWith('https://pay.example/1');
      expect(jar.values.get('bb_last_order')).toBe('BB-20261231-000042|01712345678');
    });

    it.each([
      [{ ok: false as const, status: 502, message: null }, 'gateway'],
      [
        { ok: true as const, data: { redirectUrl: 'javascript:alert(1)', expiresInSeconds: 1 } },
        'gateway',
      ],
      [{ ok: false as const, status: 429, message: null }, 'tooFast'],
    ])('shows the order and why when it cannot open (%o)', async (answer, payment) => {
      useJar(READY);
      placed();
      vi.mocked(guestApi.pay).mockResolvedValue(answer);
      await expect(placeGuestOrderAction(IDLE, ONLINE)).rejects.toBe(REDIRECTED);

      expect(goToPayment).not.toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith({
        href: { pathname: '/track-order', query: { placed: '1', payment } },
        locale: 'bn',
      });
    });

    it('is refused before ordering when it is no longer on offer', async () => {
      useJar(READY);
      vi.mocked(getPaymentOffer).mockResolvedValue({
        methods: ['CASH_ON_DELIVERY'],
        onlineRange: null,
      });
      await expect(placeGuestOrderAction(IDLE, ONLINE)).resolves.toMatchObject({
        error: 'onlineUnavailable',
      });
      expect(guestApi.place).not.toHaveBeenCalled();
    });
  });
});

describe('trackOrderAction', () => {
  it('remembers what was typed, however it was typed, and lets the page look it up', async () => {
    const jar = useJar({});
    await expect(
      trackOrderAction(IDLE, form({ orderNumber: ' bb-20261231-000042 ', phone: '০১৭১২ ৩৪৫৬৭৮' })),
    ).rejects.toBe(REDIRECTED);
    expect(jar.values.get('bb_last_order')).toBe('BB-20261231-000042|01712345678');
    expect(redirect).toHaveBeenCalledWith({ href: '/track-order', locale: 'bn' });
  });

  it.each([
    ['numberInvalid', { orderNumber: '', phone: '01712345678' }],
    ['numberInvalid', { orderNumber: 'বিবি', phone: '01712345678' }],
    ['phoneInvalid', { orderNumber: 'BB-1', phone: '' }],
  ])('says %s and remembers nothing', async (error, fields) => {
    const jar = useJar({});
    await expect(
      trackOrderAction(IDLE, form(fields as Record<string, string>)),
    ).resolves.toMatchObject({ status: 'error', error });
    expect(jar.set).not.toHaveBeenCalled();
  });
});

describe('forgetOrderAction', () => {
  it('forgets the order and shows the empty form', async () => {
    const jar = useJar({ bb_last_order: 'BB-1|01712345678' });
    await expect(forgetOrderAction()).rejects.toBe(REDIRECTED);
    expect(jar.values.has('bb_last_order')).toBe(false);
    expect(redirect).toHaveBeenCalledWith({ href: '/track-order', locale: 'bn' });
  });
});

describe('payGuestOrderAction', () => {
  it('opens the payment page for the remembered order', async () => {
    useJar({ bb_last_order: 'BB-20261231-000042|01712345678' });
    vi.mocked(guestApi.pay).mockResolvedValue({
      ok: true,
      data: { redirectUrl: 'https://pay.example/2', expiresInSeconds: 1800 },
    });
    await expect(payGuestOrderAction()).rejects.toBe(AWAY);
    expect(guestApi.pay).toHaveBeenCalledWith(CALLER, PROOF);
  });

  it('says why it cannot, and redraws the order', async () => {
    useJar({ bb_last_order: 'BB-20261231-000042|01712345678' });
    vi.mocked(guestApi.pay).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'The time to pay for this order has passed.',
    });
    await expect(payGuestOrderAction()).resolves.toMatchObject({
      status: 'error',
      error: 'windowClosed',
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('says the order is gone when nothing is remembered', async () => {
    useJar({});
    await expect(payGuestOrderAction()).resolves.toMatchObject({ error: 'gone' });
    expect(guestApi.pay).not.toHaveBeenCalled();
  });
});
