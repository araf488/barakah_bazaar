import type { ProductListQuery } from './api';
import { CATALOG_SEARCH_MAX_LENGTH, LISTING_STATUSES, type ListingStatus } from './rules';

export const CATALOG_PATHS = {
  products: '/admin/catalog',
  newProduct: '/admin/catalog/new',
  categories: '/admin/catalog/categories',
  import: '/admin/catalog/import',
} as const;

export const productPath = (id: string): string =>
  `${CATALOG_PATHS.products}/${encodeURIComponent(id)}`;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The product list's filters from its address; anything unreadable is left out. */
export const parseProductQuery = (params: Params | undefined): ProductListQuery => {
  const page = Number.parseInt(first(params?.page), 10);
  const status = first(params?.status) as ListingStatus;
  const categoryId = first(params?.categoryId);
  const search = first(params?.search).slice(0, CATALOG_SEARCH_MAX_LENGTH);
  return {
    page: Number.isInteger(page) && page > 1 ? page : 1,
    ...(LISTING_STATUSES.includes(status) ? { status } : {}),
    ...(UUID.test(categoryId) ? { categoryId } : {}),
    ...(search ? { search } : {}),
  };
};

export interface ProductHrefQuery {
  page: number;
  status?: ListingStatus | undefined;
  categoryId?: string | undefined;
  search?: string | undefined;
}

export const productsHref = (query: ProductHrefQuery): string => {
  const params = new URLSearchParams();
  for (const key of ['status', 'categoryId', 'search'] as const) {
    const value = query[key];
    if (value) {
      params.set(key, value);
    }
  }
  if (query.page > 1) {
    params.set('page', String(query.page));
  }
  const text = params.toString();
  return text ? `${CATALOG_PATHS.products}?${text}` : CATALOG_PATHS.products;
};
