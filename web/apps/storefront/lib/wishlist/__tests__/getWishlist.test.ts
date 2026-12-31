import { beforeEach, describe, expect, it, vi } from 'vitest';

import { product } from '../../../test/fixtures';

vi.mock('../../account/caller', () => ({ accountCaller: vi.fn() }));
vi.mock('../../auth/session', () => ({ getCurrentUser: vi.fn() }));
vi.mock('../../auth/api', () => ({ callApi: vi.fn() }));

const { getWishlist, isProductSaved } = await import('../getWishlist');
const { accountCaller } = await import('../../account/caller');
const { getCurrentUser } = await import('../../auth/session');
const { callApi } = await import('../../auth/api');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const USER = { id: 'u1' } as Awaited<ReturnType<typeof getCurrentUser>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(accountCaller).mockResolvedValue(CALLER);
  vi.mocked(getCurrentUser).mockResolvedValue(USER);
});

describe('getWishlist', () => {
  it('reads the caller’s saved products', async () => {
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { items: [product()] } });

    await expect(getWishlist()).resolves.toEqual({ ok: true, items: [product()] });
    expect(callApi).toHaveBeenCalledWith('GET', '/wishlist', CALLER);
  });

  it('says so when it cannot, without a session or without the API', async () => {
    vi.mocked(callApi).mockResolvedValue({ ok: false, status: 503 });
    await expect(getWishlist()).resolves.toEqual({ ok: false });

    vi.mocked(accountCaller).mockResolvedValue(null);
    await expect(getWishlist()).resolves.toEqual({ ok: false });
    expect(callApi).toHaveBeenCalledTimes(1);
  });
});

describe('isProductSaved', () => {
  it('asks about that product', async () => {
    vi.mocked(callApi).mockResolvedValue({ ok: true, data: { saved: true } });

    await expect(isProductSaved('ajwa dates')).resolves.toBe(true);
    expect(callApi).toHaveBeenCalledWith('GET', '/wishlist/ajwa%20dates', CALLER);
  });

  it('is false for a guest, without asking, and when the API does not answer', async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null);
    await expect(isProductSaved('ajwa-dates')).resolves.toBe(false);
    expect(callApi).not.toHaveBeenCalled();

    vi.mocked(callApi).mockResolvedValue({ ok: false, status: 503 });
    await expect(isProductSaved('ajwa-dates')).resolves.toBe(false);
  });
});
