import type { ProductListItem } from '../api/catalog';
import { type CallerContext, callApi } from '../auth/api';

// Server-side client for the API's saved products (src/modules/wishlist). Signed-in only.

const WISHLIST_PATH = '/wishlist';
const pathOf = (slug: string): string => `${WISHLIST_PATH}/${encodeURIComponent(slug)}`;

interface SavedState {
  saved: boolean;
}

export const wishlistApi = {
  list: (caller: CallerContext) =>
    callApi<{ items: ProductListItem[] }>('GET', WISHLIST_PATH, caller),
  isSaved: (caller: CallerContext, slug: string) =>
    callApi<SavedState>('GET', pathOf(slug), caller),
  save: (caller: CallerContext, slug: string) => callApi<SavedState>('PUT', pathOf(slug), caller),
  remove: (caller: CallerContext, slug: string) =>
    callApi<SavedState>('DELETE', pathOf(slug), caller),
};
