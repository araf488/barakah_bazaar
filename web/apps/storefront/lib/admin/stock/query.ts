import {
  BATCH_STATES,
  type BatchState,
  STOCK_FILTERS,
  STOCK_SEARCH_MAX_LENGTH,
  type StockFilter,
} from './rules';

export const ADMIN_STOCK_PATH = '/admin/stock';

/** The parts of a product's page that page on their own, by the id each is reached at. */
export const PRODUCT_SECTIONS = { batches: 'batches', history: 'history' } as const;
export type ProductSection = keyof typeof PRODUCT_SECTIONS;

export interface StockListQuery {
  page: number;
  show?: StockFilter | undefined;
  /** A hub's id. */
  hub?: string | undefined;
  search?: string | undefined;
}

export interface ProductStockQuery {
  batches: BatchState;
  batchPage: number;
  historyPage: number;
}

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

const pageOf = (value: string | string[] | undefined): number => {
  const page = Number.parseInt(first(value), 10);
  return Number.isInteger(page) && page > 1 ? page : 1;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const withParams = (path: string, params: URLSearchParams): string => {
  const text = params.toString();
  return text ? `${path}?${text}` : path;
};

/** The stock list's filters from its address; anything unreadable is left out. */
export const parseStockQuery = (params: Params | undefined): StockListQuery => {
  const show = first(params?.show) as StockFilter;
  const hub = first(params?.hub);
  const search = first(params?.search).slice(0, STOCK_SEARCH_MAX_LENGTH);
  return {
    page: pageOf(params?.page),
    ...(STOCK_FILTERS.includes(show) ? { show } : {}),
    ...(UUID.test(hub) ? { hub } : {}),
    ...(search ? { search } : {}),
  };
};

export const stockHref = (query: StockListQuery): string => {
  const params = new URLSearchParams();
  for (const key of ['show', 'hub', 'search'] as const) {
    const value = query[key];
    if (value) {
      params.set(key, value);
    }
  }
  if (query.page > 1) {
    params.set('page', String(query.page));
  }
  return withParams(ADMIN_STOCK_PATH, params);
};

export const parseProductStockQuery = (params: Params | undefined): ProductStockQuery => {
  const batches = first(params?.batches) as BatchState;
  return {
    batches: BATCH_STATES.includes(batches) ? batches : 'live',
    batchPage: pageOf(params?.batchPage),
    historyPage: pageOf(params?.historyPage),
  };
};

export const productStockPath = (productId: string): string =>
  `${ADMIN_STOCK_PATH}/${encodeURIComponent(productId)}`;

/** A product's page as `query` shows it, scrolled to `section` when one is named. */
export const productStockHref = (
  productId: string,
  { batches, batchPage, historyPage }: ProductStockQuery,
  section?: ProductSection,
): string => {
  const params = new URLSearchParams();
  if (batches !== 'live') {
    params.set('batches', batches);
  }
  if (batchPage > 1) {
    params.set('batchPage', String(batchPage));
  }
  if (historyPage > 1) {
    params.set('historyPage', String(historyPage));
  }
  const href = withParams(productStockPath(productId), params);
  return section ? `${href}#${PRODUCT_SECTIONS[section]}` : href;
};

export const RECEIVE_PATH = `${ADMIN_STOCK_PATH}/receive`;

export interface ReceiveQuery {
  /** The product being received, once chosen. */
  product?: string | undefined;
  /** The pack to start from. */
  pack?: string | undefined;
  /** Words to find a product by, before one is chosen. */
  search?: string | undefined;
}

export const parseReceiveQuery = (params: Params | undefined): ReceiveQuery => {
  const product = first(params?.product);
  const pack = first(params?.pack);
  const search = first(params?.search).slice(0, STOCK_SEARCH_MAX_LENGTH);
  return {
    ...(product ? { product } : {}),
    ...(pack ? { pack } : {}),
    ...(search ? { search } : {}),
  };
};

export const receiveHref = (query: ReceiveQuery): string => {
  const params = new URLSearchParams();
  for (const key of ['product', 'pack', 'search'] as const) {
    const value = query[key];
    if (value) {
      params.set(key, value);
    }
  }
  return withParams(RECEIVE_PATH, params);
};

export const HUBS_PATH = `${ADMIN_STOCK_PATH}/hubs`;
export const NEW_HUB_PATH = `${HUBS_PATH}/new`;

export const hubPath = (hubId: string): string => `${HUBS_PATH}/${encodeURIComponent(hubId)}`;
