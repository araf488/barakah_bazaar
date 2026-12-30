import { cache } from 'react';

import { callApi } from '../../auth/api';
import type { OrderStatus, PaymentMethod } from '../../checkout/api';
import type { Loaded } from '../orders/api';
import type { StaffRole } from '../roles';
import { staffCaller } from '../session';
import { type DashboardRange, type FeedQuery, RANGE_PARAM } from './query';

// The dashboard's "today" routes (src/modules/dashboard/today/today.controller.ts).

/** One delivery window running today. Minutes are from Dhaka midnight. */
export interface SlotToday {
  id: string;
  label: string;
  warehouse: string;
  startMinute: number;
  endMinute: number;
  booked: number;
  capacity: number;
  /** Orders still to be sent out. */
  open: number;
  /** Zero or less once ordering into it has closed. */
  minutesToCutoff: number;
  atRisk: boolean;
}

export interface QueueItem {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  /** Units to pick, across every line. */
  itemCount: number;
  area: string;
  slotLabel: string | null;
  overdue: boolean;
  placedAt: string;
}

export interface Queue {
  /** Every order waiting, not only those listed. */
  total: number;
  items: QueueItem[];
}

export interface TodayBoard {
  generatedAt: string;
  slots: SlotToday[];
  queue: Queue;
}

export interface Problems {
  unconfirmed: number;
  pickingTooLong: number;
  dispatchedTooLong: number;
  failedMessages: number;
  /** Absent for a role that may not see payments. */
  unpaidOnline?: number;
  heldPayments?: number;
  /** Absent for a role that may not see payments. */
  stuckRefunds?: number;
}

interface StockLine {
  productId: string;
  name: string;
  variant: string;
  warehouse: string;
}

export interface StockLevel extends StockLine {
  /** On the shelf less what is reserved; can be below zero. */
  available: number;
}

export interface ExpiringBatch extends StockLine {
  quantity: number;
  expiresAt: string;
  urgent: boolean;
}

export interface Listed<T> {
  total: number;
  items: T[];
}

export interface StockAlerts {
  outOfStock: Listed<StockLevel>;
  low: Listed<StockLevel>;
  expiring: Listed<ExpiringBatch>;
}

export interface WaitingReviews {
  waiting: number;
  oldestCreatedAt: string | null;
}

// The "business" routes (src/modules/dashboard/business/business.controller.ts).

/** A figure for the period beside the same figure for the period before it. */
export interface Metric {
  current: number;
  previous: number;
  /** Null when there is nothing before to compare with. */
  changePercent: number | null;
}

export type TrendBucket = 'hour' | 'day';

export interface Period {
  range: DashboardRange;
  bucket: TrendBucket;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
}

/** One step of the trend beside the matching step before. Keys are `YYYY-MM-DD` or `HH`. */
export interface TrendPoint {
  key: string;
  previousKey: string;
  orders: number;
  previousOrders: number;
  salesPoysha?: number;
  previousSalesPoysha?: number;
}

export interface PaymentShare {
  method: PaymentMethod;
  orders: number;
  salesPoysha?: number;
}

export interface SalesArea {
  district: string;
  upazila: string;
  orders: number;
}

/** How selling is going. Every optional field is absent for operations, who see no money. */
export interface Sales {
  period: Period;
  orders: Metric;
  /** In percent of the orders placed. */
  cancellationRate: Metric;
  trend: TrendPoint[];
  payments: PaymentShare[];
  /** Orders by Dhaka hour of the day, 0 to 23. */
  hours: number[];
  areas: SalesArea[];
  salesPoysha?: Metric;
  /** Zero when there were no orders. */
  averageOrderPoysha?: Metric;
  newCustomers?: Metric;
}

export interface TopProduct {
  productId: string;
  name: string;
  units: Metric;
  salesPoysha: Metric;
}

export interface CategorySales {
  categoryId: string;
  name: string;
  salesPoysha: number;
}

export interface NotSelling {
  productId: string;
  name: string;
  /** Units free to sell, across every hub. */
  available: number;
}

export interface LowRating {
  reviewId: string;
  productName: string;
  rating: number;
  title: string | null;
}

export interface Ratings {
  /** Null when there were no reviews. */
  average: number | null;
  count: number;
  low: LowRating[];
}

/** What sells and what does not. Sales here are before order discounts and partial refunds. */
export interface CatalogReport {
  period: Period;
  topProducts: TopProduct[];
  categories: CategorySales[];
  /** None sold in the last 30 days, whatever the period. */
  notSelling: Listed<NotSelling>;
  ratings: Ratings;
}

export interface TopPromotion {
  promotionId: string;
  code: string;
  redemptions: number;
  discountPoysha: number;
  salesPoysha: number;
}

export interface PromotionReport {
  period: Period;
  /** Now, whatever the period. */
  running: number;
  endingSoon: number;
  top: TopPromotion[];
}

export interface CustomerReport {
  period: Period;
  firstTime: number;
  returning: number;
  /** In percent of everyone who ordered; null when nobody did. */
  repeatRate: number | null;
  /** Untouched for a day to a week, whatever the period. */
  abandonedCarts: { count: number; valuePoysha: number };
}

export interface NewCustomer {
  id: string;
  fullName: string | null;
  createdAt: string;
  emailVerified: boolean;
  phoneVerified: boolean;
}

/** An estimate on the orders delivered in the period, for the owner. */
export interface ProfitReport {
  period: Period;
  /** Items only, less discounts and refunds. */
  revenuePoysha: number;
  /** Where it is known: see `coveragePercent`. */
  costPoysha: number;
  /** Below zero on a loss. */
  profitPoysha: number;
  /** Units whose purchase cost is known: 0 only for none, 100 only for all, null for no units. */
  coveragePercent: number | null;
}

// The "team" routes (src/modules/dashboard/team/team.controller.ts), for the owner.

/** What one person did today, by kind. `orders` counts status changes, not orders. */
export interface DoneToday {
  orders: number;
  payments: number;
  catalog: number;
  promotions: number;
  reviews: number;
  stock: number;
  other: number;
}

export interface TeamMember {
  id: string;
  /** Their email when they gave no name. */
  name: string;
  role: StaffRole;
  mfaEnabled: boolean;
  activeNow: boolean;
  /** Null when they have never signed in. */
  lastActiveAt: string | null;
  today: DoneToday;
}

export interface OrderSpeed {
  /** Medians, null when nothing was moved. */
  confirmMinutes: number | null;
  dispatchMinutes: number | null;
  perStaff: { id: string; name: string; confirmed: number; dispatched: number }[];
}

/** Seven days whatever the period; `openInvitations` is now. */
export interface Security {
  failedSignIns: number;
  failedMfa: number;
  newDevices: number;
  mfaTurnedOff: number;
  settingsChanged: number;
  openInvitations: number;
}

export interface StaffReport {
  period: Period;
  team: TeamMember[];
  speed: OrderSpeed;
  security: Security;
}

export interface Activity {
  id: string;
  source: 'audit' | 'order' | 'stock';
  at: string;
  actorId: string;
  actorName: string | null;
  /** An audit action, `order.<status>` or `stock.<reason>`. */
  action: string;
  targetType: string;
  targetId: string | null;
  /** Null when it has no name, or is gone. */
  targetLabel: string | null;
  /** Units, signed, for a stock change. */
  quantity: number | null;
}

export interface ActivityPage {
  items: Activity[];
  nextCursor: string | null;
}

const DASHBOARD = '/admin/dashboard';

const read = async <T>(section: string): Promise<Loaded<T>> => {
  const caller = await staffCaller();
  return caller ? callApi<T>('GET', `${DASHBOARD}/${section}`, caller) : { ok: false, status: 401 };
};

/** Cached per render: the slots and the queue are two cards over one answer. */
export const getTodayBoard = cache(() => read<TodayBoard>('today'));
export const getProblems = cache(() => read<Problems>('problems'));
export const getStockAlerts = cache(() => read<StockAlerts>('stock'));
export const getWaitingReviews = cache(() => read<WaitingReviews>('reviews'));

const forRange = <T>(section: string) =>
  cache((range: DashboardRange) =>
    read<T>(`${section}?${new URLSearchParams({ [RANGE_PARAM]: range })}`),
  );

export const getSales = forRange<Sales>('sales');
export const getCatalogReport = forRange<CatalogReport>('catalog');
export const getPromotionReport = forRange<PromotionReport>('promotions');
export const getCustomerReport = forRange<CustomerReport>('customers');
export const getProfit = forRange<ProfitReport>('profit');
export const getNewCustomers = cache(() => read<{ items: NewCustomer[] }>('new-customers'));
export const getStaffReport = forRange<StaffReport>('staff');

export const getActivity = ({ actorId, kind, cursor }: FeedQuery) => {
  const params = new URLSearchParams({
    ...(actorId ? { actorId } : {}),
    ...(kind ? { kind } : {}),
    ...(cursor ? { cursor } : {}),
  }).toString();
  return read<ActivityPage>(params ? `staff/feed?${params}` : 'staff/feed');
};
