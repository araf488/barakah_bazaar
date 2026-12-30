import { browserApiBaseUrl, serverApiBaseUrl } from './config';
import { cache } from 'react';

import { ApiRequestError, getJson } from './http';

// Hand-written mirrors of src/modules/catalog/dto/catalog-response.dto.ts until the generated
// client exists (web/README.md, packages/api-client). Field names match the API exactly.

export interface CategoryNode {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  imageUrl?: string | null;
  sortOrder: number;
  children: CategoryNode[];
}

export interface ProductImage {
  url: string;
  altText?: string | null;
  isPrimary: boolean;
}

export interface ProductHandling {
  isPerishable: boolean;
  storageType: 'AMBIENT' | 'CHILLED' | 'FROZEN';
  shelfLifeHours?: number | null;
  maxDeliveryDistanceKm?: number | null;
}

export interface ProductListItem {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  brand?: string | null;
  pricingMode: 'UNIT' | 'WEIGHT';
  /** The cheapest variant, in integer poysha. */
  fromPricePoysha: number;
  /** Display text for {@link fromPricePoysha}, e.g. `৳1,250.00`. */
  fromPriceFormatted: string;
  primaryImage?: ProductImage | null;
  handling: ProductHandling;
  rating: { average: number | null; count: number };
}

export interface ProductVariant {
  id: string;
  sku: string;
  nameEn: string;
  nameBn: string;
  /** Integer poysha; the only price a client calculates with. */
  pricePoysha: number;
  compareAtPricePoysha?: number | null;
  priceFormatted: string;
  weightGrams?: number | null;
  unitLabel: string;
  isDefault: boolean;
}

export interface ProductDetail extends ProductListItem {
  descriptionEn?: string | null;
  descriptionBn?: string | null;
  categorySlug: string;
  variants: ProductVariant[];
  images: ProductImage[];
}

export interface Paginated<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
  };
}

/** Categories change rarely; the shell re-reads them at most every five minutes. */
export const CATEGORY_TREE_REVALIDATE_SECONDS = 300;

/** How many matches the search overlay shows; the full list belongs to the search page. */
export const SEARCH_RESULT_LIMIT = 8;

/** Product lists change as stock and prices do; the home grid re-reads them every minute. */
export const PRODUCT_LIST_REVALIDATE_SECONDS = 60;

/** The sitemap reads the whole catalog, so it does that at most hourly. */
export const ALL_PRODUCTS_REVALIDATE_SECONDS = 3600;

/** The most the API answers with at once (PaginationDefaults.MaxLimit). */
const LARGEST_PAGE = 100;

/** 20,000 products in two languages: the 50,000 addresses one sitemap may hold are never passed. */
const MOST_PAGES = 200;

const NEWEST_SORT = 'newest';

const CATEGORIES_PATH = '/catalog/categories';
const PRODUCTS_PATH = '/catalog/products';
const RELEVANCE_SORT = 'relevance';

const bySortOrder = (a: CategoryNode, b: CategoryNode): number => a.sortOrder - b.sortOrder;

/**
 * The top-level categories for the header and footer, in the admin's order. The shell must
 * render while the API is down, so a failure degrades to no categories instead of an error page.
 */
export const fetchTopCategories = async (): Promise<CategoryNode[]> => {
  try {
    const tree = await getJson<CategoryNode[]>(`${serverApiBaseUrl()}${CATEGORIES_PATH}`, {
      next: { revalidate: CATEGORY_TREE_REVALIDATE_SECONDS },
    });
    return [...tree].sort(bySortOrder);
  } catch (error) {
    console.error('Category tree unavailable; rendering the shell without it', error);
    return [];
  }
};

/** Relevance-ranked products for a free-text query, called from the browser. */
export const searchProducts = (
  query: string,
  signal?: AbortSignal,
): Promise<Paginated<ProductListItem>> => {
  const params = new URLSearchParams({
    search: query,
    sort: RELEVANCE_SORT,
    limit: String(SEARCH_RESULT_LIMIT),
  });
  return getJson<Paginated<ProductListItem>>(
    `${browserApiBaseUrl()}${PRODUCTS_PATH}?${params.toString()}`,
    signal ? { signal } : {},
  );
};

export interface ProductFilter {
  categorySlug?: string;
  perishableOnly?: boolean;
  limit: number;
}

/** A product page, or the fact that it could not be loaded; never an exception. */
export type ProductListResult = { ok: true; page: Paginated<ProductListItem> } | { ok: false };

const filterParams = (filter: ProductFilter): URLSearchParams => {
  const params = new URLSearchParams({ sort: NEWEST_SORT, limit: String(filter.limit) });
  if (filter.categorySlug) {
    params.set('categorySlug', filter.categorySlug);
  }
  if (filter.perishableOnly) {
    params.set('perishableOnly', 'true');
  }
  return params;
};

/**
 * The newest published products for a server-rendered grid. A failure becomes `{ ok: false }`
 * so the page can show its error state instead of an error page.
 */
export const listNewestProducts = async (filter: ProductFilter): Promise<ProductListResult> => {
  try {
    const page = await getJson<Paginated<ProductListItem>>(
      `${serverApiBaseUrl()}${PRODUCTS_PATH}?${filterParams(filter).toString()}`,
      { next: { revalidate: PRODUCT_LIST_REVALIDATE_SECONDS } },
    );
    return { ok: true, page };
  } catch (error) {
    console.error('Product list unavailable; rendering the grid error state', error);
    return { ok: false };
  }
};

const productPage = (page: number): Promise<Paginated<ProductListItem>> => {
  const params = new URLSearchParams({
    sort: NEWEST_SORT,
    limit: String(LARGEST_PAGE),
    page: String(page),
  });
  return getJson<Paginated<ProductListItem>>(
    `${serverApiBaseUrl()}${PRODUCTS_PATH}?${params.toString()}`,
    { next: { revalidate: ALL_PRODUCTS_REVALIDATE_SECONDS } },
  );
};

/**
 * Every published product's slug, for the sitemap. A failure part way keeps what was read: a
 * shorter sitemap is still a true one, and leaving an address out removes nothing from search.
 */
export const fetchAllProductSlugs = async (): Promise<string[]> => {
  const slugs = new Set<string>();
  try {
    let hasNextPage = true;
    for (let page = 1; hasNextPage && page <= MOST_PAGES; page += 1) {
      const answer = await productPage(page);
      answer.items.forEach((product) => slugs.add(product.slug));
      hasNextPage = answer.meta.hasNextPage;
    }
  } catch (error) {
    console.error('Product list unavailable; the sitemap holds what was read', error);
  }
  return [...slugs];
};

/** Product pages change with price and stock; re-read at most every minute. */
export const PRODUCT_DETAIL_REVALIDATE_SECONDS = 60;

const NOT_FOUND_STATUS = 404;

/** A product, its absence, or the fact that it could not be loaded; never an exception. */
export type ProductDetailResult =
  { ok: true; product: ProductDetail } | { ok: false; notFound: boolean };

/**
 * One published product by slug. Wrapped in React's `cache` so the page and its metadata share
 * one request per render. An unpublished or unknown slug is `notFound`, not an error.
 */
export const getProductBySlug = cache(async (slug: string): Promise<ProductDetailResult> => {
  try {
    const product = await getJson<ProductDetail>(
      `${serverApiBaseUrl()}${PRODUCTS_PATH}/${encodeURIComponent(slug)}`,
      { next: { revalidate: PRODUCT_DETAIL_REVALIDATE_SECONDS } },
    );
    return { ok: true, product };
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === NOT_FOUND_STATUS) {
      return { ok: false, notFound: true };
    }
    console.error('Product detail unavailable; rendering the product error state', error);
    return { ok: false, notFound: false };
  }
});

/** Depth-first search of the category tree, so a sub-category's name can be shown. */
export const findCategoryBySlug = (
  tree: CategoryNode[],
  slug: string,
): CategoryNode | undefined => {
  for (const node of tree) {
    if (node.slug === slug) {
      return node;
    }
    const child = findCategoryBySlug(node.children, slug);
    if (child) {
      return child;
    }
  }
  return undefined;
};
