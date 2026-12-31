'use server';

import { refresh } from 'next/cache';
import { getLocale } from 'next-intl/server';

import type { StorefrontLocale } from '../../i18n/messages';
import { redirect } from '../../i18n/navigation';
import { accountCaller } from '../account/caller';
import { productPath, ROUTES } from '../routes';
import { wishlistApi } from './api';
import { SAVE_FIELD, SAVE_ON } from './fields';

/** Message keys under `wishlist.errors`. */
export type WishlistErrorKey = 'gone' | 'full' | 'failed';

export interface SavedProductState {
  saved: boolean;
  error?: WishlistErrorKey;
}

const UNAUTHORIZED = 401;

const ERROR_BY_STATUS: Record<number, WishlistErrorKey> = { 404: 'gone', 409: 'full' };

const signIn = async (slug: string): Promise<never> =>
  redirect({
    href: { pathname: ROUTES.signIn, query: { next: productPath(slug) } },
    locale: (await getLocale()) as StorefrontLocale,
  });

/**
 * Saves a product for later, or forgets it. A guest is asked to sign in and brought back to the
 * product, where one more tap saves it.
 */
export async function setSavedAction(
  prev: SavedProductState,
  form: FormData,
): Promise<SavedProductState> {
  const slug = String(form.get('slug') ?? '');
  const save = form.get(SAVE_FIELD) === SAVE_ON;
  if (!slug) {
    return { saved: prev.saved, error: 'failed' };
  }
  const caller = await accountCaller();
  if (!caller) {
    return signIn(slug);
  }
  const result = await (save ? wishlistApi.save(caller, slug) : wishlistApi.remove(caller, slug));
  if (result.ok) {
    refresh();
    return { saved: result.data.saved };
  }
  if (result.status === UNAUTHORIZED) {
    return signIn(slug);
  }
  return { saved: prev.saved, error: ERROR_BY_STATUS[result.status] ?? 'failed' };
}
