import { accountCaller } from '../account/caller';
import type { ProductListItem } from '../api/catalog';
import { getCurrentUser } from '../auth/session';
import { wishlistApi } from './api';

export type WishlistOutcome = { ok: true; items: ProductListItem[] } | { ok: false };

/** The signed-in shopper's saved products; `ok: false` when there is no session or no API. */
export const getWishlist = async (): Promise<WishlistOutcome> => {
  const caller = await accountCaller();
  const result = caller ? await wishlistApi.list(caller) : null;
  return result?.ok ? { ok: true, items: result.data.items } : { ok: false };
};

/** Whether this shopper saved the product. A guest has saved nothing, and nor has a failed read. */
export const isProductSaved = async (slug: string): Promise<boolean> => {
  const caller = (await getCurrentUser()) ? await accountCaller() : null;
  const result = caller ? await wishlistApi.isSaved(caller, slug) : null;
  return result?.ok === true && result.data.saved;
};
