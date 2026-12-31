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
  /** The usual price of that same variant while it sells for less. */
  fromCompareAtPricePoysha: number | null;
  /** The largest saving on any size, in whole percent. */
  topSavingPercent: number | null;
  sizeCount: number;
  /** False once no size can be bought; the cart checks again. */
  inStock: boolean;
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
  inStock: boolean;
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

/** One read of the tree per render, shared by the header, the footer and the page. */
const readCategoryTree = cache(async (): Promise<CategoryNode[]> => {
  const tree = await getJson<CategoryNode[]>(`${serverApiBaseUrl()}${CATEGORIES_PATH}`, {
    next: { revalidate: CATEGORY_TREE_REVALIDATE_SECONDS },
  });
  return [...tree].sort(bySortOrder);
});

const bySortOrder = (a: CategoryNode, b: CategoryNode): number => a.sortOrder - b.sortOrder;

/**
 * The top-level categories for the header and footer, in the admin's order. The shell must
 * render while the API is down, so a failure degrades to no categories instead of an error page.
 */
export const fetchTopCategories = async (): Promise<CategoryNode[]> => {
  try {
    return await readCategoryTree();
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
  /** Only products with a size below its usual price. */
  onOffer?: boolean;
  /** Newest first unless given. */
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'relevance';
  /** The first page unless given. */
  page?: number;
  limit: number;
  /** Words to search for. */
  search?: string;
}

/** A product page, or the fact that it could not be loaded; never an exception. */
export type ProductListResult = { ok: true; page: Paginated<ProductListItem> } | { ok: false };

const filterParams = (filter: ProductFilter): URLSearchParams => {
  const params = new URLSearchParams({
    sort: filter.sort ?? NEWEST_SORT,
    limit: String(filter.limit),
  });
  if (filter.page && filter.page > 1) {
    params.set('page', String(filter.page));
  }
  if (filter.search) {
    params.set('search', filter.search);
  }
  if (filter.categorySlug) {
    params.set('categorySlug', filter.categorySlug);
  }
  if (filter.perishableOnly) {
    params.set('perishableOnly', 'true');
  }
  if (filter.onOffer) {
    params.set('onOffer', 'true');
  }
  return params;
};

/**
 * Published products for a server-rendered grid. A failure becomes `{ ok: false }` so the page
 * can show its error state instead of an error page.
 */
export const listProducts = async (filter: ProductFilter): Promise<ProductListResult> => {
  try {
    const page = await getJson<Paginated<ProductListItem>>(
      `${serverApiBaseUrl()}${PRODUCTS_PATH}?${filterParams(filter).toString()}`,
      // Anyone can invent search words, so keeping an answer to each would fill the disk.
      filter.search
        ? { cache: 'no-store' }
        : { next: { revalidate: PRODUCT_LIST_REVALIDATE_SECONDS } },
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

/**
 * The way down to a category: its ancestors from the top, then itself. Empty when no category
 * in the tree has the slug.
 */
export const findCategoryTrail = (tree: CategoryNode[], slug: string): CategoryNode[] => {
  for (const node of tree) {
    if (node.slug === slug) {
      return [node];
    }
    const below = findCategoryTrail(node.children, slug);
    if (below.length > 0) {
      return [node, ...below];
    }
  }
  return [];
};

/** The category with this slug at any depth, so a sub-category's name can be shown. */
export const findCategoryBySlug = (tree: CategoryNode[], slug: string): CategoryNode | undefined =>
  findCategoryTrail(tree, slug).at(-1);

/** Every category in the tree, each followed by the ones beneath it. */
export const flattenCategories = (tree: CategoryNode[]): CategoryNode[] =>
  tree.flatMap((node) => [node, ...flattenCategories(node.children)]);

/** A category with its ancestors, its absence, or the fact that the tree could not be read. */
export type CategoryResult =
  | { ok: true; category: CategoryNode; ancestors: CategoryNode[] }
  | { ok: false; notFound: boolean };

/**
 * One category for its own page. Unlike {@link fetchTopCategories} this keeps "no such category"
 * apart from "could not ask", so an outage never answers 404 for a page that exists.
 */
export const getCategoryBySlug = async (slug: string): Promise<CategoryResult> => {
  try {
    const trail = findCategoryTrail(await readCategoryTree(), slug);
    const category = trail.at(-1);
    return category
      ? { ok: true, category, ancestors: trail.slice(0, -1) }
      : { ok: false, notFound: true };
  } catch (error) {
    console.error('Category tree unavailable; rendering the category error state', error);
    return { ok: false, notFound: false };
  }
};
