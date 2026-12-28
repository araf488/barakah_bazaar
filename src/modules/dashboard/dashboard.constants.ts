/**
 * The ranges the business sections can be asked for, as they appear in `?range=`, and how many
 * Dhaka calendar days each covers. Today is the last of those days.
 */
export const DashboardRangeDays = {
  today: 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
} as const;

export type DashboardRange = keyof typeof DashboardRangeDays;

/** What a business section covers when `?range=` is left out. */
export const DefaultDashboardRange: DashboardRange = '30d';

/** How far back a product must have sold nothing to be "not selling", whatever range is asked for. */
export const NotSellingRange: DashboardRange = '30d';

/** One bar or point of a chart: an hour of today, or a whole day. */
export type DashboardBucket = 'hour' | 'day';

export const DashboardConstants = {
  RouteBase: 'admin/dashboard',
  /** Orders listed under "Ship first". The total beside them counts them all. */
  QueueRowLimit: 20,
  /** Rows in each stock list. The total beside them counts them all. */
  StockRowLimit: 10,
  /** Delivery areas listed under the sales, the busiest first. */
  AreaRowLimit: 8,
  /** Products listed as best selling, by sales. */
  TopProductRowLimit: 10,
  /** Categories listed, by sales. */
  CategoryRowLimit: 8,
  /** Products listed as not selling. The total beside them counts them all. */
  NotSellingRowLimit: 10,
  /** The newest low ratings listed. */
  LowRatingRowLimit: 5,
  /** Promo codes listed, the most used first. */
  TopPromotionRowLimit: 5,
  /** The newest accounts listed. */
  NewCustomerRowLimit: 5,
} as const;

/** How long is too long. Durations are in minutes unless the name says otherwise. */
export const DashboardThresholds = {
  Unconfirmed: 30,
  Picking: 2 * 60,
  Dispatched: 6 * 60,
  UnpaidBkash: 15,
  /** How far back undelivered messages are counted. */
  FailedMessages: 24 * 60,
  /** A slot starting sooner than this with orders still in the hub is flagged. */
  SlotAlert: 60,
  /** Units left that count as low where no reorder level is set. */
  LowStockUnits: 5,
  ExpiringDays: 7,
  ExpiringUrgentDays: 3,
  /** Stars, and fewer, that make a rating a low one. */
  LowRating: 2,
  /** A running promo code that stops within this many days is "ending soon". */
  PromotionEndingDays: 7,
  /** A basket is abandoned once untouched for a day, and forgotten once untouched for a week. */
  AbandonedCartAfterDays: 1,
  AbandonedCartUntilDays: 7,
} as const;

export const DashboardMessages = {
  /** A section's data could not be read. The other sections still load. */
  Unavailable: 'Could not load this part of the dashboard. Please try again.',
} as const;
