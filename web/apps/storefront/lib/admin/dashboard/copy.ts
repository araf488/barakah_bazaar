import type { CountForms } from '../plural';
import type { DoneToday, Problems, Security, TrendBucket } from './api';
import type { ActivityKind, DashboardRange, OverviewTab } from './query';

// The dashboard's words. English only, like the rest of the portal.

/** Each tab's name, which is also the title of what it opens. */
export const OVERVIEW_TABS_COPY: Readonly<Record<OverviewTab | 'label', string>> = {
  label: 'Overview sections',
  glance: 'At a glance',
  today: 'Today',
  queue: 'To send',
  stock: 'Stock',
  sales: 'Sales',
  profit: 'Profit',
  products: 'Products',
  customers: 'Customers',
  team: 'Team',
  activity: 'Activity',
};

/** What a tab covers, for those that do not report on a period. */
export const TAB_CAPTIONS = {
  glance: 'The last 30 days in charts',
  today: 'What needs attention now',
  queue: 'Orders waiting to go out, most urgent first',
  stock: 'What has run out, is running low or expires soon',
  team: 'Who is working, what they did, and how fast orders move',
  activity: 'What staff did, newest first',
} as const;

/** The day and time the numbers on screen are from. */
export const UPDATED_COPY = '{date}, updated {time}';

export const SECTION_COPY = {
  loading: 'Loading',
  error: 'Couldn’t load {what}.',
  retry: 'Try again',
  showing: 'Showing {shown} of {total}',
} as const;

export const SLOTS_COPY = {
  title: 'Delivery slots',
  what: 'the delivery slots',
  empty: 'No delivery slots run today.',
  booked: '{booked} of {capacity} booked',
  closesIn: 'Ordering closes in {time}',
  closed: 'Ordering closed',
  toSend: '{count} to send',
  nothingToSend: 'Nothing left to send',
  atRisk: { one: '{count} order not sent yet', other: '{count} orders not sent yet' },
} as const;

export const QUEUE_COPY = {
  title: 'Ship first',
  pickingTitle: 'Picking list',
  what: 'the orders to send',
  empty: 'Nothing to send right now.',
  count: { one: '{count} order', other: '{count} orders' },
  items: { one: '{count} item', other: '{count} items' },
  noSlot: 'No slot',
  overdue: 'Overdue',
  placed: 'Placed {age}',
  viewAll: 'View all orders',
} as const;

export const PROBLEMS_COPY = {
  title: 'Problems',
  what: 'the problems',
  clear: 'All clear.',
} as const;

/** What each count is a count of. The limits are the API's (dashboard.constants.ts). */
export const PROBLEM_LABELS: Readonly<Record<keyof Problems, CountForms>> = {
  unconfirmed: {
    one: 'order not confirmed after 30 minutes',
    other: 'orders not confirmed after 30 minutes',
  },
  heldPayments: {
    one: 'payment to check before picking',
    other: 'payments to check before picking',
  },
  pickingTooLong: {
    one: 'order in picking for over 2 hours',
    other: 'orders in picking for over 2 hours',
  },
  dispatchedTooLong: {
    one: 'order out for delivery for over 6 hours',
    other: 'orders out for delivery for over 6 hours',
  },
  unpaidOnline: {
    one: 'online order unpaid after 15 minutes',
    other: 'online orders unpaid after 15 minutes',
  },
  stuckRefunds: { one: 'refund to check', other: 'refunds to check' },
  failedMessages: {
    one: 'message not delivered in the last 24 hours',
    other: 'messages not delivered in the last 24 hours',
  },
};

export const STOCK_COPY = {
  title: 'Stock alerts',
  what: 'the stock alerts',
  caption: 'Low means 5 or fewer left, unless the hub has its own level.',
  outOfStock: 'Out of stock',
  low: 'Low',
  expiring: 'Expiring within 7 days',
  noneOut: 'Nothing is out of stock.',
  noneLow: 'Nothing is running low.',
  noneExpiring: 'Nothing expires in the next 7 days.',
  left: '{count} left',
  short: '{count} short',
  units: { one: '{count} unit', other: '{count} units' },
  expires: 'Expires {date}',
  expired: 'Expired {date}',
} as const;

export const REVIEWS_CARD_COPY = {
  title: 'Reviews waiting',
  what: 'the waiting reviews',
  empty: 'No reviews are waiting.',
  waiting: { one: '{count} review to decide', other: '{count} reviews to decide' },
  oldest: 'Oldest written {age}',
} as const;

/** Names the choice of period, for a screen reader. */
export const PERIOD_LABEL = 'Period';

/** How each period is named: on its button, in a legend, and in a sentence. */
export const RANGE_COPY: Readonly<
  Record<
    DashboardRange,
    {
      label: string;
      current: string;
      previous: string;
      caption: string;
      empty: string;
      /** Ends a sentence: "No reviews in the last 7 days." */
      during: string;
    }
  >
> = {
  today: {
    label: 'Today',
    current: 'Today',
    previous: 'Yesterday',
    caption: 'Today so far, compared with yesterday up to the same time',
    empty: 'No orders today yet.',
    during: 'today yet',
  },
  '7d': {
    label: '7 days',
    current: 'Last 7 days',
    previous: '7 days before',
    caption: 'Last 7 days, compared with the 7 days before',
    empty: 'No orders in the last 7 days.',
    during: 'in the last 7 days',
  },
  '30d': {
    label: '30 days',
    current: 'Last 30 days',
    previous: '30 days before',
    caption: 'Last 30 days, compared with the 30 days before',
    empty: 'No orders in the last 30 days.',
    during: 'in the last 30 days',
  },
  '90d': {
    label: '90 days',
    current: 'Last 90 days',
    previous: '90 days before',
    caption: 'Last 90 days, compared with the 90 days before',
    empty: 'No orders in the last 90 days.',
    during: 'in the last 90 days',
  },
};

export const CHART_COPY = {
  showTable: 'Show as a table',
  /** Names the scrolling table apart from the card it is in. */
  table: '{title}, table',
  soFar: '{step} so far',
} as const;

export const SALES_COPY = {
  what: 'the sales figures',
  keyFigures: 'Key figures',
  sales: 'Sales',
  orders: 'Orders',
  averageOrder: 'Average order',
  cancellationRate: 'Cancellation rate',
  newCustomers: 'New customers',
  noOrders: 'No orders',
  /** Read out in place of the arrow beside a change. */
  up: 'Up',
  down: 'Down',
  from: 'from {previous}',
  same: 'Same as before',
  noneBefore: 'None before',
  noOrdersBefore: 'No orders before',
  moneyNote:
    'Sales is the value of the orders placed, delivery included, less refunds. Cancelled orders and unpaid online orders are left out.',
  ordersNote: 'Cancelled, refunded and unpaid online orders are left out of the order count.',
  rateNote: 'The cancellation rate counts orders cancelled or refunded after they were placed.',
} as const;

export const TREND_COPY = {
  salesTitle: { hour: 'Sales by hour', day: 'Sales by day' },
  ordersTitle: { hour: 'Orders by hour', day: 'Orders by day' },
  step: { hour: 'Hour', day: 'Day' },
  /** The dot that ends the line: the step is unfinished, so it sits low until it is over. */
  lastStep: { hour: 'This hour so far', day: 'Today so far' },
  compared: 'Compared with',
} as const satisfies Record<string, string | Record<TrendBucket, string>>;

export const GLANCE_COPY = {
  sampleTitle: 'Sample data',
  sampleBody:
    'The numbers on this tab are made up, to show how the charts will look. The other tabs show the shop’s own numbers.',
  trafficTitle: 'Visitors, registrations and orders by day',
  visitors: 'Website visitors',
  registrations: 'New registrations',
  statusTitle: 'Orders by status, last 7 days',
  ordersTotal: { one: 'order', other: 'orders' },
  categoriesTitle: 'Sales by category, last 7 days',
  customersTitle: 'Customers ordering, last 7 days',
  day: 'Day',
  total: 'Total',
  firstOrder: 'First order',
  returning: 'Ordered before',
  stockTitle: 'Stock health',
  products: { one: 'product', other: 'products' },
  stock: { enough: 'Enough', low: 'Running low', out: 'Out of stock' },
} as const;

export const PAYMENTS_CARD_COPY = {
  title: 'Payment methods',
  orders: { one: '{count} order', other: '{count} orders' },
} as const;

export const HOURS_COPY = {
  title: 'Orders by hour of the day',
  busiest: 'Busiest from {from} to {to}',
  hour: 'Hour',
} as const;

export const AREAS_COPY = {
  title: 'Busiest areas',
  area: '{upazila}, {district}',
} as const;

export const CATALOG_COPY = {
  what: 'the product figures',
  units: { one: '{count} unit', other: '{count} units' },
} as const;

export const TOP_PRODUCTS_COPY = {
  title: 'Best sellers',
  caption: 'By sales, before order discounts and partial refunds.',
  empty: 'Nothing sold {during}.',
  unitsBefore: '{units}, {previous} before',
} as const;

export const CATEGORIES_COPY = {
  title: 'Top categories',
  empty: 'Nothing sold {during}.',
} as const;

export const NOT_SELLING_COPY = {
  title: 'Not selling',
  caption: 'On sale and in stock, with none sold in the last 30 days, whatever period is chosen.',
  empty: 'No product in stock has gone 30 days without a sale.',
  inStock: '{count} in stock',
} as const;

export const RATINGS_COPY = {
  title: 'Ratings',
  empty: 'No published reviews {during}.',
  outOf: 'out of 5',
  from: { one: 'from {count} published review', other: 'from {count} published reviews' },
  low: 'Newest with 1 or 2 stars',
  noneLow: 'None had fewer than 3 stars.',
  stars: { one: '{count} star', other: '{count} stars' },
  view: 'View published reviews',
} as const;

export const PROMOTIONS_CARD_COPY = {
  title: 'Promo codes',
  what: 'the promo codes',
  running: { one: '{count} code running', other: '{count} codes running' },
  endingSoon: '{count} ending within 7 days',
  noneRunning: 'No code is running.',
  empty: 'No codes were used {during}.',
  orders: { one: '{count} order', other: '{count} orders' },
  discount: '{amount} discount given',
  caption: 'Most used first. The amount is what those orders are worth, less refunds.',
  viewAll: 'View all codes',
} as const;

export const CUSTOMERS_COPY = {
  title: 'Who is ordering',
  what: 'the customer figures',
  empty: 'Nobody has ordered {during}.',
  firstTime: 'First order',
  returning: 'Ordered before',
  customers: { one: '{count} customer', other: '{count} customers' },
  cartsTitle: 'Abandoned carts',
  carts: { one: '{count} cart worth {value}', other: '{count} carts worth {value}' },
  noCarts: 'None right now.',
  cartsCaption: 'Untouched for 1 to 7 days with no order since, whatever period is chosen.',
} as const;

export const NEW_CUSTOMERS_COPY = {
  title: 'Newest customers',
  what: 'the newest customers',
  empty: 'No customers have signed up yet.',
  noName: 'No name given',
  joined: 'Joined {age}',
  email: { yes: 'Email verified', no: 'Email not verified' },
  phone: { yes: 'Phone verified', no: 'Phone not verified' },
} as const;

export const PROFIT_COPY = {
  title: 'Profit estimate',
  what: 'the profit estimate',
  empty: 'No orders were delivered {during}.',
  noCosts:
    'None of the units delivered has a purchase cost. Add one when receiving stock to see profit here.',
  revenue: 'Items delivered',
  cost: 'Purchase cost',
  profit: 'Estimated profit',
  loss: 'Estimated loss',
  covered: 'The purchase cost of every unit delivered is known.',
  partly:
    'Estimate: {coverage} of units have a purchase cost. The rest count as free here, so the real profit is lower.',
  caption:
    'Goes by the day of delivery, after discounts and refunds. Delivery fees, spoiled stock and running costs are left out, and so are orders refunded in full.',
} as const;

export const TEAM_NOW_COPY = {
  title: 'Team now',
  what: 'the team',
  activeNow: 'Active now',
  active: 'Active {when}',
  never: 'Never signed in',
  noMfa: 'Two-step sign-in is off',
  nothing: 'Nothing done yet today',
  today: '{done} today',
  /** Read out after a name, which opens that person's activity. */
  open: 'see activity',
} as const;

/** What each count of "done today" is a count of. */
export const DONE_LABELS: Readonly<Record<keyof DoneToday, CountForms>> = {
  orders: { one: '{count} order update', other: '{count} order updates' },
  payments: { one: '{count} payment', other: '{count} payments' },
  catalog: { one: '{count} catalog change', other: '{count} catalog changes' },
  promotions: { one: '{count} promo code change', other: '{count} promo code changes' },
  reviews: { one: '{count} review decided', other: '{count} reviews decided' },
  stock: { one: '{count} stock change', other: '{count} stock changes' },
  other: { one: '{count} other change', other: '{count} other changes' },
};

export const SPEED_COPY = {
  title: 'Order speed',
  what: 'the order speed',
  empty: 'Staff did not confirm or send out any orders {during}.',
  confirm: 'Placed to confirmed',
  dispatch: 'Confirmed to out for delivery',
  none: 'None',
  caption:
    '{period}. Half of the orders were faster than this and half slower. Orders paid online confirm themselves, so the first figure leaves them out.',
  table: 'Orders moved by each person',
  person: 'Name',
  confirmed: 'Confirmed',
  dispatched: 'Sent out',
} as const;

export const SECURITY_COPY = {
  title: 'Security, last 7 days',
  what: 'the security counts',
  caption: 'Staff accounts only, whatever period is chosen. Open invitations are as of now.',
  view: 'See sign-in activity',
} as const;

export const SECURITY_LABELS: Readonly<Record<keyof Security, string>> = {
  failedSignIns: 'Failed sign-ins',
  failedMfa: 'Wrong two-step codes',
  newDevices: 'Sign-ins on a new device',
  mfaTurnedOff: 'Two-step rule turned off',
  settingsChanged: 'Other sign-in settings changed',
  openInvitations: 'Open staff invitations',
};

export const ACTIVITY_COPY = {
  title: 'Activity',
  what: 'the activity',
  staff: 'Staff member',
  everyone: 'Everyone',
  /** Someone in the address who is not on the team any more, or a team that did not load. */
  someone: 'Selected person',
  kind: 'Kind',
  everything: 'Everything',
  apply: 'Show',
  clear: 'Clear',
  empty: 'No staff activity yet.',
  noMatch: 'Nothing matches these filters.',
  noOlder: 'There is nothing older.',
  older: 'Older',
  newest: 'Back to newest',
  pages: 'Activity pages',
  unknownActor: 'A removed account',
  note: 'Payments collected, refunds and review decisions are listed only from when this page was added.',
} as const;

export const KIND_LABELS: Readonly<Record<ActivityKind, string>> = {
  orders: 'Orders',
  payments: 'Payments',
  catalog: 'Catalog',
  promotions: 'Promo codes',
  reviews: 'Reviews',
  stock: 'Stock',
  staff: 'Staff and settings',
  'sign-in': 'Sign-ins',
};

/** What was done, after the person's name. `{target}` is where a link to it goes. */
export const ACTIVITY_LABELS: Readonly<Record<string, string>> = {
  'order.placed': 'switched {target} to cash on delivery',
  'order.confirmed': 'confirmed {target}',
  'order.picking': 'started picking {target}',
  'order.dispatched': 'sent out {target}',
  'order.delivered': 'marked {target} delivered',
  'order.cancelled': 'cancelled {target}',
  'order.refunded': 'marked {target} refunded',
  'payment.cash_collected': 'recorded cash for {target}',
  'payment.refunded': 'recorded a refund on {target}',
  'payment.approved': 'approved the payment for {target}',
  'payment.refund_claim_resolved': 'settled a stuck refund on {target}',
  'category.created': 'added {target}',
  'category.updated': 'edited {target}',
  'category.deactivated': 'switched off {target}',
  'product.created': 'added {target}',
  'product.imported': 'imported {target}',
  'product.updated': 'edited {target}',
  'product.published': 'published {target}',
  'product.unpublished': 'unpublished {target}',
  'product.deactivated': 'switched off {target}',
  'variant.created': 'added the pack {target}',
  'variant.updated': 'edited the pack {target}',
  'variant.deactivated': 'switched off the pack {target}',
  'product_image.added': 'added a photo to {target}',
  'product_image.updated': 'edited a photo of {target}',
  'product_image.removed': 'removed a photo from {target}',
  'promotion.created': 'added {target}',
  'promotion.updated': 'edited {target}',
  'review.published': 'published {target}',
  'review.rejected': 'rejected {target}',
  'customer.disabled': 'disabled the account of {target}',
  'customer.enabled': 'enabled the account of {target}',
  'customer.created_by_staff': 'made an account for {target}',
  'staff.role_changed': 'changed the role of {target}',
  'staff.disabled': 'disabled the account of {target}',
  'staff.enabled': 'enabled the account of {target}',
  'staff.signed_out': 'signed {target} out everywhere',
  'staff.two_step_reset': 'reset the two-step sign-in of {target}',
  'staff.profile_updated': 'changed their own name or phone',
  'staff.invited': 'invited {target}',
  'staff.invitation_resent': 'sent the invitation again to {target}',
  'staff.invitation_revoked': 'withdrew the invitation to {target}',
  'staff.invitation_accepted': 'accepted a staff invitation',
  'delivery_zone.created': 'added {target}',
  'delivery_zone.updated': 'edited {target}',
  'delivery_slot.created': 'added {target}',
  'delivery_slot.updated': 'edited {target}',
  'stock.low_level_changed': 'changed the low-stock level of {target}',
  'stock.cost_changed': 'changed what {target} cost to buy',
  'warehouse.created': 'added {target}',
  'warehouse.updated': 'edited {target}',
  'warehouse.deactivated': 'switched off {target}',
  'warehouse.reactivated': 'switched on {target}',
  'stock.receipt': 'received {units} of {target}',
  'stock.adjustment': 'corrected the stock of {target} by {change}',
  'stock.damage': 'wrote off {units} of {target} as damaged',
  'stock.expiry': 'wrote off {units} of {target} as expired',
  'stock.return': 'took back {units} of {target}',
  'stock.transfer_in': 'moved in {units} of {target}',
  'stock.transfer_out': 'moved out {units} of {target}',
  'auth.login': 'signed in',
  'auth.login_failed': 'had a failed sign-in',
  'auth.mfa_failed': 'had a wrong two-step code',
  'auth.logout': 'signed out',
  'auth.session_revoked': 'signed out a device',
  'auth.password_changed': 'changed their password',
  'auth.new_device': 'signed in on a new device',
  'auth.settings_updated': 'changed the sign-in settings',
  'auth.staff_mfa_disabled': 'turned off two-step sign-in for all staff',
  'auth.staff_mfa_enabled': 'turned on two-step sign-in for all staff',
};

/** An action this list does not have yet, said plainly rather than hidden. */
export const UNKNOWN_ACTIVITY = 'did “{action}” on {target}';

/** How a target reads with its name, and without one. */
export const TARGET_LABELS: Readonly<Record<string, { named: string; unnamed: string }>> = {
  Order: { named: 'order {label}', unnamed: 'an order' },
  Product: { named: '{label}', unnamed: 'a product' },
  ProductVariant: { named: '{label}', unnamed: 'a product' },
  Category: { named: 'the category {label}', unnamed: 'a category' },
  Promotion: { named: 'the code {label}', unnamed: 'a promo code' },
  Review: { named: 'a review of {label}', unnamed: 'a review' },
  User: { named: '{label}', unnamed: 'a user' },
  Customer: { named: '{label}', unnamed: 'a customer' },
  StaffInvitation: { named: '{label}', unnamed: 'someone' },
  DeliveryZone: { named: 'the zone {label}', unnamed: 'a delivery zone' },
  DeliverySlot: { named: 'the slot {label}', unnamed: 'a delivery slot' },
  Warehouse: { named: 'the hub {label}', unnamed: 'a hub' },
};

export const UNKNOWN_TARGET = { named: '{label}', unnamed: 'something' } as const;
