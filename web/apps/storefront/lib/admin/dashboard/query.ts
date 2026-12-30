import { ADMIN_ROUTES } from '../routes';

/** The periods the business half can report on, as the API names them (`DashboardRange`). */
export const DASHBOARD_RANGES = ['today', '7d', '30d', '90d'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const DEFAULT_RANGE: DashboardRange = '30d';

/** The query parameter carrying the chosen period: `/admin?range=7d`. */
export const RANGE_PARAM = 'range';

/** The parts of the dashboard, in the order of their tabs. Which role has which: `rules.ts`. */
export const OVERVIEW_TABS = [
  'glance',
  'today',
  'queue',
  'stock',
  'sales',
  'profit',
  'products',
  'customers',
  'team',
  'activity',
] as const;
export type OverviewTab = (typeof OVERVIEW_TABS)[number];

/** Every role has this one, so it is what opens when no other is asked for. */
export const DEFAULT_TAB: OverviewTab = 'glance';

/** The query parameter carrying the open tab: `/admin?tab=sales`. */
export const TAB_PARAM = 'tab';

export type DashboardParams = Record<string, string | string[] | undefined>;

/** A parameter's value, the first when it is repeated. */
const firstOf = (params: DashboardParams | undefined, name: string): string | undefined => {
  const value = params?.[name];
  return Array.isArray(value) ? value[0] : value;
};

/** The chosen period. Anything unreadable gives the default: a hand-edited link still opens. */
export const parseRange = (params: DashboardParams | undefined): DashboardRange => {
  const asked = firstOf(params, RANGE_PARAM);
  return DASHBOARD_RANGES.find((range) => range === asked) ?? DEFAULT_RANGE;
};

/** The tab asked for, with the same leniency. Whether the reader has it is `openTab`'s to say. */
export const parseTab = (params: DashboardParams | undefined): OverviewTab => {
  const asked = firstOf(params, TAB_PARAM);
  return OVERVIEW_TABS.find((tab) => tab === asked) ?? DEFAULT_TAB;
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

/** The query parameters of the feed: `/admin?tab=activity&staff=<id>&kind=orders&after=<cursor>`. */
export const FEED_PARAMS = { actorId: 'staff', kind: 'kind', cursor: 'after' } as const;

const FEED_KEYS = ['actorId', 'kind', 'cursor'] as const;

/** The tab the feed is on. */
export const FEED_TAB: OverviewTab = 'activity';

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
  const first = (name: string): string => firstOf(params, name) ?? '';
  const actorId = first(FEED_PARAMS.actorId);
  const kind = ACTIVITY_KINDS.find((known) => known === first(FEED_PARAMS.kind));
  const cursor = first(FEED_PARAMS.cursor);
  return {
    ...(UUID.test(actorId) ? { actorId } : {}),
    ...(kind ? { kind } : {}),
    ...(CURSOR.test(cursor) ? { cursor } : {}),
  };
};

/** What the overview shows. Whatever is absent is at its default. */
export interface OverviewView {
  tab?: OverviewTab;
  range?: DashboardRange;
  /** Only the activity tab has one; for any other it is left out of the address. */
  feed?: FeedQuery;
}

/** The overview's address for a view; whatever is at its default is left out. */
export const overviewHref = ({
  tab = DEFAULT_TAB,
  range = DEFAULT_RANGE,
  feed = {},
}: OverviewView): string => {
  const params = new URLSearchParams();
  if (tab !== DEFAULT_TAB) {
    params.set(TAB_PARAM, tab);
  }
  if (range !== DEFAULT_RANGE) {
    params.set(RANGE_PARAM, range);
  }
  for (const key of FEED_KEYS) {
    const value = tab === FEED_TAB ? feed[key] : undefined;
    if (value) {
      params.set(FEED_PARAMS[key], value);
    }
  }
  const text = params.toString();
  return text ? `${ADMIN_ROUTES.home}?${text}` : ADMIN_ROUTES.home;
};

/** The feed's address, opened at its top. The period is kept for the way back. */
export const feedHref = (range: DashboardRange, feed: FeedQuery): string =>
  `${overviewHref({ tab: FEED_TAB, range, feed })}#${FEED_ID}`;
