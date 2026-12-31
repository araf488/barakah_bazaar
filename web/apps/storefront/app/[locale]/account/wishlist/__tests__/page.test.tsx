import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { product } from '../../../../../test/fixtures';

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
vi.mock('../../../../../lib/cart/getCart', () => ({ getCart: vi.fn(async () => ({ lines: [] })) }));
vi.mock('../../../../../lib/wishlist/getWishlist', () => ({ getWishlist: vi.fn() }));
vi.mock('../../../../../lib/wishlist/actions', () => ({}));
vi.mock('../../../../../lib/cart/actions', () => ({}));

const { default: WishlistPage, generateMetadata } = await import('../page');
const { getCurrentUser } = await import('../../../../../lib/auth/session');
const { getWishlist } = await import('../../../../../lib/wishlist/getWishlist');
const { redirect } = await import('../../../../../i18n/navigation');
const { SavedProducts } = await import('../../../../../components/wishlist/SavedProducts');

type AnyElement = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;
const params = { params: Promise.resolve({ locale: 'en' }) };

describe('saved products page', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends a guest to sign in, and back here after', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);

    await expect(WishlistPage(params)).rejects.toBe(REDIRECTED);
    expect(redirect).toHaveBeenCalledWith({
      href: { pathname: '/sign-in', query: { next: '/account/wishlist' } },
      locale: 'en',
    });
    expect(getWishlist).not.toHaveBeenCalled();
  });

  it('shows what the customer saved', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ id: 'u1' } as never);
    vi.mocked(getWishlist).mockResolvedValue({ ok: true, items: [product()] });

    const page = (await WishlistPage(params)) as AnyElement;
    const list = ([] as ReactNode[])
      .concat(page.props.children)
      .find((el) => isValidElement(el) && el.type === SavedProducts) as AnyElement;

    expect(list.props.result).toEqual({ ok: true, items: [product()] });
  });

  it('is kept out of search engines', async () => {
    await expect(generateMetadata(params)).resolves.toMatchObject({
      title: 't:wishlist.title · t:pdp.titleSuffix',
      robots: { index: false, follow: false },
    });
  });
});
