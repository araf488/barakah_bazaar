import { POYSHA_PER_TAKA } from '@barakah/ui';

import { DHAKA_TIME_ZONE } from '../../dates';
import type { OrderStatus } from '../../checkout/api';
import type { StaffRole } from '../roles';
import type { Metric, Sales, TrendPoint } from './api';
import type { OverviewTab } from './query';

// Made-up numbers for the "At a glance" charts, until they are connected to the API. Nothing here
// is the shop's own, and the tab says so. To connect it, build a `Glance` from the dashboard's
// real reads and delete this file with the notice in `GlanceSection`.

/** The one tab that shows these numbers. */
export const SAMPLE_TAB: OverviewTab = 'glance';

export type GlanceCategory = 'dates' | 'dairy' | 'groceries' | 'fruit' | 'care';

export interface CategoryDay {
  /** `YYYY-MM-DD` in Dhaka. */
  key: string;
  salesPoysha: Readonly<Record<GlanceCategory, number>>;
}

export interface CustomerDay {
  key: string;
  firstOrder: number;
  returning: number;
}

export interface StockHealth {
  enough: number;
  low: number;
  out: number;
}

/** One count over the period: its total against the period before, and day by day. */
export interface DailyCount {
  metric: Metric;
  days: readonly number[];
}

/** From looking to buying. Counts only, so every role may see it. */
export interface Traffic {
  /** `YYYY-MM-DD` in Dhaka, one for each day of the counts. */
  keys: readonly string[];
  visitors: DailyCount;
  registrations: DailyCount;
  orders: DailyCount;
}

/** Everything the tab draws. */
export interface Glance {
  traffic: Traffic;
  sales: Sales;
  /** Orders placed in the last seven days, by where they are now. */
  statuses: readonly { status: OrderStatus; orders: number }[];
  /** The last seven days, oldest first. */
  categories: readonly CategoryDay[];
  customers: readonly CustomerDay[];
  stock: StockHealth;
}

/** Who sees what was sold in taka, as the API's sales report has it. */
const MONEY_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'MARKETING'];

const DAY_MS = 86_400_000;
const PERCENT = 100;
const WEEK_DAYS = 7;

const ORDERS = [
  18, 21, 19, 24, 29, 33, 22, 20, 23, 25, 27, 34, 38, 26, 24, 27, 26, 30, 37, 41, 29, 28, 31, 30,
  35, 43, 47, 34, 33, 36,
] as const;
const PREVIOUS_ORDERS = [
  15, 16, 18, 17, 23, 27, 19, 17, 18, 21, 20, 26, 30, 21, 19, 22, 21, 24, 29, 32, 23, 22, 24, 25,
  27, 33, 36, 27, 26, 28,
] as const;
/** The average order in taka, repeating week by week. */
const AVERAGE_TAKA = [1120, 1085, 1190, 1240, 1310, 1385, 1160] as const;
const PREVIOUS_AVERAGE_TAKA = [1060, 1040, 1110, 1150, 1230, 1290, 1090] as const;
const NEW_CUSTOMERS = [
  4, 5, 3, 6, 8, 9, 5, 4, 6, 5, 7, 9, 11, 6, 5, 7, 6, 8, 10, 12, 7, 6, 8, 7, 9, 12, 14, 8, 8, 9,
] as const;
const PREVIOUS_NEW_CUSTOMERS = 182;
const VISITORS = [
  612, 655, 598, 702, 841, 926, 688, 640, 671, 718, 755, 902, 1014, 731, 694, 748, 722, 815, 989,
  1102, 807, 779, 842, 830, 921, 1138, 1246, 913, 896, 948,
] as const;
const PREVIOUS_VISITORS = 20480;

const ONLINE_SHARE = 0.38;
/** Of the last seven days' orders. */
const UNFINISHED = { PLACED: 17, CONFIRMED: 34, PICKING: 22, DISPATCHED: 41 } as const;
const CANCELLED_THIS_WEEK = 13;
const CANCELLED = 26;
const PREVIOUS_CANCELLED = 31;
const STOCK: StockHealth = { enough: 142, low: 17, out: 6 };
/** Out of a hundred, for each category; care products take what is left. */
const CATEGORY_SHARES = { dates: 30, dairy: 22, groceries: 25, fruit: 14 } as const;

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

const metric = (current: number, previous: number): Metric => ({
  current,
  previous,
  changePercent: Math.round(((current - previous) / previous) * PERCENT * 10) / 10,
});

const DAY_KEY = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: DHAKA_TIME_ZONE,
});

const dayKey = (now: Date, daysAgo: number): string =>
  DAY_KEY.format(new Date(now.getTime() - daysAgo * DAY_MS));

const salesOf = (orders: number, averages: readonly number[], index: number): number =>
  orders * (averages[index % averages.length] ?? 0) * POYSHA_PER_TAKA;

const trendOf = (now: Date): Required<TrendPoint>[] =>
  ORDERS.map((orders, index) => {
    const daysAgo = ORDERS.length - 1 - index;
    const previousOrders = PREVIOUS_ORDERS[index] ?? 0;
    return {
      key: dayKey(now, daysAgo),
      previousKey: dayKey(now, daysAgo + ORDERS.length),
      orders,
      previousOrders,
      salesPoysha: salesOf(orders, AVERAGE_TAKA, index),
      previousSalesPoysha: salesOf(previousOrders, PREVIOUS_AVERAGE_TAKA, index),
    };
  });

const withoutMoney = ({ key, previousKey, orders, previousOrders }: TrendPoint): TrendPoint => ({
  key,
  previousKey,
  orders,
  previousOrders,
});

const trafficOf = (trend: readonly TrendPoint[]): Traffic => {
  const orders = trend.map((point) => point.orders);
  return {
    keys: trend.map((point) => point.key),
    visitors: { metric: metric(sum(VISITORS), PREVIOUS_VISITORS), days: VISITORS },
    registrations: {
      metric: metric(sum(NEW_CUSTOMERS), PREVIOUS_NEW_CUSTOMERS),
      days: NEW_CUSTOMERS,
    },
    orders: {
      metric: metric(sum(orders), sum(trend.map((point) => point.previousOrders))),
      days: orders,
    },
  };
};

/** Orders by hour of the day: quiet at night, busiest in the evening. */
const HOURS = [
  6, 3, 1, 0, 0, 2, 9, 18, 31, 44, 52, 58, 49, 41, 38, 46, 57, 72, 91, 104, 88, 61, 34, 15,
] as const;

const salesReport = (now: Date, seesMoney: boolean): Sales => {
  const trend = trendOf(now);
  const orders = sum(trend.map((point) => point.orders));
  const previousOrders = sum(trend.map((point) => point.previousOrders));
  const sales = sum(trend.map((point) => point.salesPoysha));
  const previousSales = sum(trend.map((point) => point.previousSalesPoysha));
  const online = Math.round(orders * ONLINE_SHARE);
  const onlineSales = Math.round(sales * ONLINE_SHARE);
  const cancelledShare = (cancelled: number, kept: number): number =>
    (cancelled / (cancelled + kept)) * PERCENT;

  return {
    period: {
      range: '30d',
      bucket: 'day',
      from: dayKey(now, ORDERS.length - 1),
      to: now.toISOString(),
      previousFrom: dayKey(now, ORDERS.length * 2 - 1),
      previousTo: dayKey(now, ORDERS.length),
    },
    orders: metric(orders, previousOrders),
    cancellationRate: metric(
      cancelledShare(CANCELLED, orders),
      cancelledShare(PREVIOUS_CANCELLED, previousOrders),
    ),
    trend: seesMoney ? trend : trend.map(withoutMoney),
    payments: [
      {
        method: 'CASH_ON_DELIVERY',
        orders: orders - online,
        ...(seesMoney ? { salesPoysha: sales - onlineSales } : {}),
      },
      {
        method: 'SSLCOMMERZ',
        orders: online,
        ...(seesMoney ? { salesPoysha: onlineSales } : {}),
      },
    ],
    hours: [...HOURS],
    areas: [],
    ...(seesMoney
      ? {
          salesPoysha: metric(sales, previousSales),
          averageOrderPoysha: metric(
            Math.round(sales / orders),
            Math.round(previousSales / previousOrders),
          ),
          newCustomers: metric(sum(NEW_CUSTOMERS), PREVIOUS_NEW_CUSTOMERS),
        }
      : {}),
  };
};

const categoryDay = ({ key, salesPoysha }: Required<TrendPoint>): CategoryDay => {
  const share = (percent: number): number => Math.round((salesPoysha * percent) / PERCENT);
  const dates = share(CATEGORY_SHARES.dates);
  const dairy = share(CATEGORY_SHARES.dairy);
  const groceries = share(CATEGORY_SHARES.groceries);
  const fruit = share(CATEGORY_SHARES.fruit);
  const care = salesPoysha - dates - dairy - groceries - fruit;
  return { key, salesPoysha: { dates, dairy, groceries, fruit, care } };
};

/** The made-up numbers for this role, with money only for a role that sees it. */
export const sampleGlance = (role: StaffRole, now: Date): Glance => {
  const trend = trendOf(now);
  const week = trend.slice(-WEEK_DAYS);
  const orders = sum(week.map((point) => point.orders));
  const weekOfNew = NEW_CUSTOMERS.slice(-WEEK_DAYS);
  return {
    sales: salesReport(now, MONEY_ROLES.includes(role)),
    traffic: trafficOf(trend),
    statuses: [
      { status: 'PLACED', orders: UNFINISHED.PLACED },
      { status: 'CONFIRMED', orders: UNFINISHED.CONFIRMED },
      { status: 'PICKING', orders: UNFINISHED.PICKING },
      { status: 'DISPATCHED', orders: UNFINISHED.DISPATCHED },
      { status: 'DELIVERED', orders: orders - sum(Object.values(UNFINISHED)) },
      { status: 'CANCELLED', orders: CANCELLED_THIS_WEEK },
    ],
    categories: week.map(categoryDay),
    customers: week.map((point, index) => {
      const firstOrder = weekOfNew[index] ?? 0;
      return { key: point.key, firstOrder, returning: point.orders - firstOrder };
    }),
    stock: STOCK,
  };
};
