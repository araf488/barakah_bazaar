import { CATALOG_ROLES, DELIVERY_ROLES, ORDER_ROLES, type StaffRole } from '../roles';

// Which role sees which part of the dashboard. Mirrors the `@Roles` on the API's
// `/admin/dashboard/*` routes, which decide: this only keeps a role from being shown a card whose
// data the API would refuse.

export type DashboardSectionKey =
  | 'today'
  | 'problems'
  | 'stock'
  | 'reviews'
  | 'sales'
  | 'catalog'
  | 'promotions'
  | 'customers'
  | 'newCustomers'
  | 'profit'
  | 'staff';

export const DASHBOARD_SECTIONS: Readonly<Record<DashboardSectionKey, readonly StaffRole[]>> = {
  today: ['SUPER_ADMIN', 'OPS', 'WAREHOUSE'],
  problems: ['SUPER_ADMIN', 'OPS', 'SUPPORT'],
  stock: ['SUPER_ADMIN', 'WAREHOUSE'],
  reviews: ['SUPER_ADMIN', 'MARKETING'],
  sales: ['SUPER_ADMIN', 'OPS', 'MARKETING'],
  catalog: ['SUPER_ADMIN', 'MARKETING'],
  promotions: ['SUPER_ADMIN', 'MARKETING'],
  customers: ['SUPER_ADMIN', 'MARKETING'],
  newCustomers: ['SUPER_ADMIN', 'SUPPORT'],
  profit: ['SUPER_ADMIN'],
  staff: ['SUPER_ADMIN'],
};

export const canSee = (section: DashboardSectionKey, role: StaffRole): boolean =>
  DASHBOARD_SECTIONS[section].includes(role);

/** Whether a row about an order may link to it; otherwise the same row is plain text. */
export const canOpenOrders = (role: StaffRole): boolean => ORDER_ROLES.includes(role);

/** Whether a row about a product may link to its catalog page. */
export const canOpenProducts = (role: StaffRole): boolean => CATALOG_ROLES.includes(role);

/** Whether a delivery slot may link to its page; the warehouse only sees how full it is. */
export const canOpenSlots = (role: StaffRole): boolean => DELIVERY_ROLES.includes(role);

/** How often an open, visible dashboard fetches itself again. */
export const REFRESH_INTERVAL_MS = 60_000;
