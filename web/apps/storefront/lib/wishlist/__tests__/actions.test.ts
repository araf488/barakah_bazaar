import { beforeEach, describe, expect, it, vi } from 'vitest';

const REDIRECTED = new Error('NEXT_REDIRECT');

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn(async () => 'bn') }));
vi.mock('../../../i18n/navigation', () => ({
  redirect: vi.fn(() => {
    throw REDIRECTED;
  }),
}));
vi.mock('../../account/caller', () => ({ accountCaller: vi.fn() }));
vi.mock('../api', () => ({ wishlistApi: { save: vi.fn(), remove: vi.fn() } }));

const { setSavedAction } = await import('../actions');
const { accountCaller } = await import('../../account/caller');
const { wishlistApi } = await import('../api');
const { redirect } = await import('../../../i18n/navigation');
const { refresh } = await import('next/cache');

const CALLER = { deviceId: 'd', accessToken: 'at' };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const refusal = (status: number) => ({ ok: false as const, status });
const SIGN_IN = {
  href: { pathname: '/sign-in', query: { next: '/p/ajwa-dates' } },
  locale: 'bn',
};

describe('setSavedAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(accountCaller).mockResolvedValue(CALLER);
  });

  it('saves, and removes, the product named', async () => {
    vi.mocked(wishlistApi.save).mockResolvedValue({ ok: true, data: { saved: true } });
    vi.mocked(wishlistApi.remove).mockResolvedValue({ ok: true, data: { saved: false } });

    await expect(
      setSavedAction({ saved: false }, form({ slug: 'ajwa-dates', save: '1' })),
    ).resolves.toEqual({ saved: true });
    expect(wishlistApi.save).toHaveBeenCalledWith(CALLER, 'ajwa-dates');

    await expect(
      setSavedAction({ saved: true }, form({ slug: 'ajwa-dates', save: '' })),
    ).resolves.toEqual({ saved: false });
    expect(wishlistApi.remove).toHaveBeenCalledWith(CALLER, 'ajwa-dates');
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('asks a guest to sign in and brings them back to the product', async () => {
    vi.mocked(accountCaller).mockResolvedValue(null);

    await expect(
      setSavedAction({ saved: false }, form({ slug: 'ajwa-dates', save: '1' })),
    ).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith(SIGN_IN);
    expect(wishlistApi.save).not.toHaveBeenCalled();
  });

  it('does the same when the session has ended', async () => {
    vi.mocked(wishlistApi.save).mockResolvedValue(refusal(401));

    await expect(
      setSavedAction({ saved: false }, form({ slug: 'ajwa-dates', save: '1' })),
    ).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith(SIGN_IN);
  });

  it.each([
    [404, 'gone'],
    [409, 'full'],
    [503, 'failed'],
  ])('keeps the heart as it was after a %i and says why', async (status, error) => {
    vi.mocked(wishlistApi.save).mockResolvedValue(refusal(status));

    await expect(
      setSavedAction({ saved: false }, form({ slug: 'ajwa-dates', save: '1' })),
    ).resolves.toEqual({ saved: false, error });
  });

  it('refuses a form without a product', async () => {
    await expect(setSavedAction({ saved: true }, form({}))).resolves.toEqual({
      saved: true,
      error: 'failed',
    });
    expect(accountCaller).not.toHaveBeenCalled();
  });
});
