import type { ProductFilter } from './api/catalog';
import { ROUTES } from './routes';

/**
 * The orders a shopper may pick, spelt as the API spells them. Not its `name_asc`: that sorts by
 * the English name, which looks random to someone reading Bangla ones.
 */
const BROWSE_SORTS = ['newest', 'price_asc', 'price_desc'] as const;

/** A search starts at the best match instead of the newest product. */
const SEARCH_SORTS = ['relevance', 'price_asc', 'price_desc'] as const;

export type ListingSort = (typeof BROWSE_SORTS | typeof SEARCH_SORTS)[number];

/** Shorter than this, a word matches too much for the API to search it. */
export const MIN_TERM_LENGTH = 2;

/** The API refuses a longer one (catalog product-query DTO). */
export const MAX_TERM_LENGTH = 120;

/** Fills whole rows of two, three and four cards alike. */
export const LISTING_PAGE_SIZE = 24;

/** Far past any catalog this shop will have; a made-up page number goes no further. */
const LAST_PAGE_ASKED_FOR = 500;

export const SORT_PARAM = 'sort';
export const FRESH_PARAM = 'fresh';
export const FRESH_ON = '1';
export const TERM_PARAM = 'q';
const PAGE_PARAM = 'page';

/** What a product list shows: its order, whether only fresh items, and which page. */
export interface ListingParams {
  sort: ListingSort;
  freshOnly: boolean;
  page: number;
  /** What was searched for; left out when browsing. */
  term?: string;
  /** Only products at a reduced price; the offers page's own address says so, not its query. */
  offersOnly?: true;
}

/** The orders this list offers, the one it starts with first. */
export const sortsOf = ({ term }: Pick<ListingParams, 'term'>): readonly ListingSort[] =>
  term === undefined ? BROWSE_SORTS : SEARCH_SORTS;

export const FIRST_PAGE: ListingParams = { sort: 'newest', freshOnly: false, page: 1 };

export type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const pageOf = (value: string | undefined): number => {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= LAST_PAGE_ASKED_FOR ? page : 1;
};

/** The list the address bar asks for; anything unknown falls back to the start. */
const listOf = (search: SearchParams, term?: string): ListingParams => {
  const sorts = sortsOf(term === undefined ? {} : { term });
  return {
    sort: sorts.find((sort) => sort === first(search[SORT_PARAM])) ?? sorts[0] ?? 'newest',
    freshOnly: first(search[FRESH_PARAM]) === FRESH_ON,
    page: pageOf(first(search[PAGE_PARAM])),
    ...(term === undefined ? {} : { term }),
  };
};

export const parseListing = (search: SearchParams): ListingParams => listOf(search);

export const parseOffers = (search: SearchParams): ListingParams => ({
  ...listOf(search),
  offersOnly: true,
});

/** The search the address bar asks for, or `null` when it names nothing to search for. */
export const parseSearch = (search: SearchParams): ListingParams | null => {
  const term = (first(search[TERM_PARAM]) ?? '').trim().slice(0, MAX_TERM_LENGTH);
  return term.length >= MIN_TERM_LENGTH ? listOf(search, term) : null;
};

/** The query string of one list; defaults are left out so an address stays short. */
export const listingQuery = (list: ListingParams): Record<string, string> => {
  const { sort, freshOnly, page, term } = list;
  return {
    ...(term === undefined ? {} : { [TERM_PARAM]: term }),
    ...(sort === sortsOf(list)[0] ? {} : { [SORT_PARAM]: sort }),
    ...(freshOnly ? { [FRESH_PARAM]: FRESH_ON } : {}),
    ...(page > 1 ? { [PAGE_PARAM]: String(page) } : {}),
  };
};

/** The first page of what a search for these words finds. */
export const searchHref = (term: string) => ({
  pathname: ROUTES.search,
  query: { [TERM_PARAM]: term.trim() },
});

/** A link target for the i18n `Link` and router. */
export const listingHref = (path: string, list: ListingParams) => ({
  pathname: path,
  query: listingQuery(list),
});

/**
 * The address search engines keep for one page of a list. Each page holds different products, so
 * it keeps its number; order and the fresh filter only rearrange the same ones.
 */
export const canonicalListingPath = (path: string, { page }: ListingParams): string =>
  page > 1 ? `${path}?${PAGE_PARAM}=${page}` : path;

export const toListingFilter = (list: ListingParams, categorySlug?: string): ProductFilter => ({
  limit: LISTING_PAGE_SIZE,
  sort: list.sort,
  page: list.page,
  ...(list.freshOnly ? { perishableOnly: true } : {}),
  ...(list.offersOnly ? { onOffer: true } : {}),
  ...(categorySlug ? { categorySlug } : {}),
  ...(list.term === undefined ? {} : { search: list.term }),
});
