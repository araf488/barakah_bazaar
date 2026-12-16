export const PROMOTION_PATHS = {
  list: '/admin/promotions',
  create: '/admin/promotions/new',
} as const;

export const promotionPath = (id: string): string =>
  `${PROMOTION_PATHS.list}/${encodeURIComponent(id)}`;

type Params = Record<string, string | string[] | undefined>;

/** The list's page from its address; anything unreadable is the first page. */
export const parsePromotionPage = (params: Params | undefined): number => {
  const raw = params?.page;
  const page = Number.parseInt((Array.isArray(raw) ? raw[0] : raw) ?? '', 10);
  return Number.isInteger(page) && page > 1 ? page : 1;
};

export const promotionsHref = (page: number): string =>
  page > 1 ? `${PROMOTION_PATHS.list}?page=${page}` : PROMOTION_PATHS.list;
