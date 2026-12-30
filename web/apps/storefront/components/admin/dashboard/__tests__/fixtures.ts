import type {
  Activity,
  ActivityPage,
  CatalogReport,
  CustomerReport,
  Metric,
  NewCustomer,
  Problems,
  ProfitReport,
  PromotionReport,
  QueueItem,
  Sales,
  SlotToday,
  StaffReport,
  StockAlerts,
  TeamMember,
  TodayBoard,
} from '../../../../lib/admin/dashboard/api';

/** 10:42 am on Monday 28 December in Dhaka. */
export const NOW = new Date('2026-12-28T04:42:00.000Z');

export const slot = (overrides: Partial<SlotToday> = {}): SlotToday => ({
  id: 'slot-1',
  label: 'Late morning',
  warehouse: 'Dhaka hub',
  startMinute: 660,
  endMinute: 780,
  booked: 14,
  capacity: 20,
  open: 9,
  minutesToCutoff: 45,
  atRisk: false,
  ...overrides,
});

export const queueItem = (overrides: Partial<QueueItem> = {}): QueueItem => ({
  orderId: 'order-1',
  orderNumber: 'BB-20261228-000041',
  status: 'CONFIRMED',
  itemCount: 3,
  area: 'Dhanmondi',
  slotLabel: 'Late morning',
  overdue: false,
  placedAt: '2026-12-28T04:00:00.000Z',
  ...overrides,
});

export const board = (overrides: Partial<TodayBoard> = {}): TodayBoard => ({
  generatedAt: NOW.toISOString(),
  slots: [slot()],
  queue: { total: 1, items: [queueItem()] },
  ...overrides,
});

export const problems = (overrides: Partial<Problems> = {}): Problems => ({
  unconfirmed: 0,
  pickingTooLong: 0,
  dispatchedTooLong: 0,
  failedMessages: 0,
  ...overrides,
});

export const stock = (overrides: Partial<StockAlerts> = {}): StockAlerts => ({
  outOfStock: { total: 0, items: [] },
  low: { total: 0, items: [] },
  expiring: { total: 0, items: [] },
  ...overrides,
});

export const stockLine = {
  productId: 'p-ajwa',
  name: 'Ajwa Dates',
  variant: '500g',
  warehouse: 'Dhaka hub',
};

export const metric = (
  current: number,
  previous: number,
  changePercent: number | null,
): Metric => ({ current, previous, changePercent });

/** Two days of a 30-day period: enough to read every card, and money for the roles that see it. */
export const sales = (overrides: Partial<Sales> = {}): Sales => ({
  period: {
    range: '30d',
    bucket: 'day',
    from: '2026-11-28T18:00:00.000Z',
    to: NOW.toISOString(),
    previousFrom: '2026-10-29T18:00:00.000Z',
    previousTo: '2026-11-28T04:42:00.000Z',
  },
  orders: metric(6, 8, -25),
  cancellationRate: metric(14.3, 11.1, 28.8),
  trend: [
    {
      key: '2026-12-27',
      previousKey: '2026-11-27',
      orders: 2,
      previousOrders: 4,
      salesPoysha: 430_000,
      previousSalesPoysha: 484_000,
    },
    {
      key: '2026-12-28',
      previousKey: '2026-11-28',
      orders: 4,
      previousOrders: 4,
      salesPoysha: 800_000,
      previousSalesPoysha: 500_000,
    },
  ],
  payments: [
    { method: 'CASH_ON_DELIVERY', orders: 5, salesPoysha: 1_030_000 },
    { method: 'SSLCOMMERZ', orders: 1, salesPoysha: 200_000 },
  ],
  hours: Array.from({ length: 24 }, (_, hour) => ({ 10: 2, 18: 4 })[hour] ?? 0),
  areas: [
    { district: 'Dhaka', upazila: 'Dhanmondi', orders: 4 },
    { district: 'Gazipur', upazila: 'Tongi', orders: 2 },
  ],
  salesPoysha: metric(1_230_000, 984_000, 25),
  averageOrderPoysha: metric(205_000, 123_000, 66.7),
  newCustomers: metric(3, 3, 0),
  ...overrides,
});

/** The same answer as operations get it: the money keys are not there at all. */
export const salesWithoutMoney = (): Sales => {
  const { period, orders, cancellationRate, trend, payments, hours, areas } = sales();
  return {
    period,
    orders,
    cancellationRate,
    hours,
    areas,
    trend: trend.map(({ key, previousKey, orders: placed, previousOrders }) => ({
      key,
      previousKey,
      orders: placed,
      previousOrders,
    })),
    payments: payments.map(({ method, orders: placed }) => ({ method, orders: placed })),
  };
};

export const catalog = (overrides: Partial<CatalogReport> = {}): CatalogReport => ({
  period: sales().period,
  topProducts: [
    {
      productId: 'p-ajwa',
      name: 'Ajwa Dates',
      units: metric(12, 8, 50),
      salesPoysha: metric(1_440_000, 960_000, 50),
    },
    {
      productId: 'p-honey',
      name: 'Sundarban Honey',
      units: metric(1, 0, null),
      salesPoysha: metric(85_000, 0, null),
    },
  ],
  categories: [
    { categoryId: 'c-dates', name: 'Dates', salesPoysha: 1_440_000 },
    { categoryId: 'c-honey', name: 'Honey', salesPoysha: 360_000 },
  ],
  notSelling: {
    total: 1,
    items: [{ productId: 'p-ghee', name: 'Pabna Ghee', available: 1_240 }],
  },
  ratings: {
    average: 4.3,
    count: 12,
    low: [
      { reviewId: 'r-1', productName: 'Pabna Ghee', rating: 1, title: 'Leaking jar' },
      { reviewId: 'r-2', productName: 'Ajwa Dates', rating: 2, title: null },
    ],
  },
  ...overrides,
});

export const promotions = (overrides: Partial<PromotionReport> = {}): PromotionReport => ({
  period: sales().period,
  running: 3,
  endingSoon: 1,
  top: [
    {
      promotionId: 'promo-1',
      code: 'EID10',
      redemptions: 7,
      discountPoysha: 70_000,
      salesPoysha: 1_230_000,
    },
  ],
  ...overrides,
});

export const customers = (overrides: Partial<CustomerReport> = {}): CustomerReport => ({
  period: sales().period,
  firstTime: 3,
  returning: 1,
  repeatRate: 25,
  abandonedCarts: { count: 2, valuePoysha: 345_000 },
  ...overrides,
});

export const newCustomer = (overrides: Partial<NewCustomer> = {}): NewCustomer => ({
  id: 'u-9',
  fullName: 'Nusrat Jahan',
  createdAt: '2026-12-28T02:42:00.000Z',
  emailVerified: true,
  phoneVerified: false,
  ...overrides,
});

export const profit = (overrides: Partial<ProfitReport> = {}): ProfitReport => ({
  period: sales().period,
  revenuePoysha: 1_200_000,
  costPoysha: 750_000,
  profitPoysha: 450_000,
  coveragePercent: 62.5,
  ...overrides,
});

const IDLE = { orders: 0, payments: 0, catalog: 0, promotions: 0, reviews: 0, stock: 0, other: 0 };

export const member = (overrides: Partial<TeamMember> = {}): TeamMember => ({
  id: '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11',
  name: 'Karim Ali',
  role: 'OPS',
  mfaEnabled: true,
  activeNow: true,
  lastActiveAt: '2026-12-28T04:40:00.000Z',
  today: { ...IDLE, orders: 3, payments: 1 },
  ...overrides,
});

export const idle = (overrides: Partial<TeamMember> = {}): TeamMember =>
  member({ activeNow: false, lastActiveAt: null, today: IDLE, ...overrides });

export const staffReport = (overrides: Partial<StaffReport> = {}): StaffReport => ({
  period: sales().period,
  team: [member()],
  speed: {
    confirmMinutes: 14,
    dispatchMinutes: 95,
    perStaff: [{ id: 'u-karim', name: 'Karim Ali', confirmed: 12, dispatched: 9 }],
  },
  security: {
    failedSignIns: 2,
    failedMfa: 0,
    newDevices: 1,
    mfaTurnedOff: 0,
    settingsChanged: 0,
    openInvitations: 1,
  },
  ...overrides,
});

export const activity = (overrides: Partial<Activity> = {}): Activity => ({
  id: 'a-1',
  source: 'order',
  at: '2026-12-28T04:30:00.000Z',
  actorId: '7d3f3f0e-6f0a-4c53-9f0e-0c9a4b6f3a11',
  actorName: 'Karim Ali',
  action: 'order.confirmed',
  targetType: 'Order',
  targetId: 'o-1',
  targetLabel: 'BB-20261228-000041',
  quantity: null,
  ...overrides,
});

export const activityPage = (overrides: Partial<ActivityPage> = {}): ActivityPage => ({
  items: [activity()],
  nextCursor: null,
  ...overrides,
});
