import { ADMIN_ROUTES } from '../routes';

/** The periods the business half can report on, as the API names them (`DashboardRange`). */
export const DASHBOARD_RANGES = ['today', '7d', '30d', '90d'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const DEFAULT_RANGE: DashboardRange = '30d';

/** The query parameter carrying the chosen period: `/admin?range=7d`. */
export const RANGE_PARAM = 'range';

export type DashboardParams = Record<string, string | string[] | undefined>;

/** The chosen period. Anything unreadable gives the default: a hand-edited link still opens. */
export const parseRange = (params: DashboardParams | undefined): DashboardRange => {
  const value = params?.[RANGE_PARAM];
  const asked = Array.isArray(value) ? value[0] : value;
  return DASHBOARD_RANGES.find((range) => range === asked) ?? DEFAULT_RANGE;
};

/** What the activity feed can be narrowed to, as the API names them (`ActivityKind`). */
export const ACTIVITY_KINDS = [
  'orders',
  'payments',
  'catalog',
  'promotions',
  'reviews',
  'stock',
  'staff',
  'sign-in',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** The query parameters of the feed: `/admin?staff=<id>&kind=orders&after=<cursor>`. */
export const FEED_PARAMS = { actorId: 'staff', kind: 'kind', cursor: 'after' } as const;

/** Where the feed is on the page, so a link that changes it can open at its top. */
export const FEED_ID = 'activity';

/** Whose activity, of which kind, and from what place. An absent one does not narrow. */
export interface FeedQuery {
  actorId?: string | undefined;
  kind?: ActivityKind | undefined;
  /** `nextCursor` of the page before; absent at the newest. */
  cursor?: string | undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The shape of the API's cursors, and the longest it reads. Whether one is real is its call. */
const CURSOR = /^[\w-]{1,200}$/;

/** The feed's filters and place. Like the period, anything unreadable is left out. */
export const parseFeed = (params: DashboardParams | undefined): FeedQuery => {
  const first = (name: string): string => {
    const value = params?.[name];
    return (Array.isArray(value) ? value[0] : value) ?? '';
  };
  const actorId = first(FEED_PARAMS.actorId);
  const kind = ACTIVITY_KINDS.find((known) => known === first(FEED_PARAMS.kind));
  const cursor = first(FEED_PARAMS.cursor);
  return {
    ...(UUID.test(actorId) ? { actorId } : {}),
    ...(kind ? { kind } : {}),
    ...(CURSOR.test(cursor) ? { cursor } : {}),
  };
};

/** The overview's address for a period and a feed; whatever is at its default is left out. */
export const overviewHref = (range: DashboardRange, feed: FeedQuery = {}): string => {
  const params = new URLSearchParams();
  if (range !== DEFAULT_RANGE) {
    params.set(RANGE_PARAM, range);
  }
  for (const key of ['actorId', 'kind', 'cursor'] as const) {
    const value = feed[key];
    if (value) {
      params.set(FEED_PARAMS[key], value);
    }
  }
  const text = params.toString();
  return text ? `${ADMIN_ROUTES.home}?${text}` : ADMIN_ROUTES.home;
};

/** The same address, opened at the feed. */
export const feedHref = (range: DashboardRange, feed: FeedQuery): string =>
  `${overviewHref(range, feed)}#${FEED_ID}`;
