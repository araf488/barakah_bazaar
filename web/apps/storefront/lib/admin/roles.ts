// Who may open which part of the portal. Mirrors the API's `@Roles` decorators: the API is the
// authority and refuses anything this gets wrong; this only keeps staff from seeing links and
// pages that would answer 403.

export const STAFF_ROLES = ['SUPER_ADMIN', 'OPS', 'WAREHOUSE', 'MARKETING', 'SUPPORT'] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

/** Any account's role: a staff one, or the customer's. */
export type AccountRole = StaffRole | 'CUSTOMER';

export const isStaffRole = (role: string): role is StaffRole =>
  (STAFF_ROLES as readonly string[]).includes(role);

/** How each role reads in the portal. */
export const ROLE_LABELS: Readonly<Record<StaffRole, string>> = {
  SUPER_ADMIN: 'Super admin',
  OPS: 'Operations',
  WAREHOUSE: 'Warehouse',
  MARKETING: 'Marketing',
  SUPPORT: 'Support',
};

/** Who runs orders and their money: the API's `@Roles(SUPER_ADMIN, OPS)` on both. */
export const ORDER_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'OPS'];

/** Who sets delivery fees and times: the API's `@Roles(SUPER_ADMIN, OPS)` on `/admin/delivery`. */
export const DELIVERY_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'OPS'];

/** Who edits the catalog, promotions and reviews: the API's `@Roles(SUPER_ADMIN, MARKETING)`. */
export const CATALOG_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'MARKETING'];

/** Who runs the stock: the API's `@Roles(SUPER_ADMIN, WAREHOUSE)` on `/admin/inventory`. */
export const STOCK_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'WAREHOUSE'];

/** Who looks after customers: the API's `@Roles(SUPER_ADMIN, SUPPORT)` on `/admin/users`. */
export const CUSTOMER_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'SUPPORT'];

/** Who runs the team: the API's `@Roles(SUPER_ADMIN)` on roles, invitations, the audit log and
 * the sign-in settings. */
export const STAFF_ADMIN_ROLES: readonly StaffRole[] = ['SUPER_ADMIN'];

export type AdminSectionKey =
  | 'overview'
  | 'orders'
  | 'payments'
  | 'delivery'
  | 'stock'
  | 'catalog'
  | 'promotions'
  | 'reviews'
  | 'customers'
  | 'staff'
  | 'signInSettings'
  | 'auditLog';

export interface AdminSection {
  key: AdminSectionKey;
  label: string;
  path: string;
  /** Every staff role when absent. */
  roles?: readonly StaffRole[];
}

/**
 * The portal's sections, in sidebar order. A section is listed only once its pages exist, so the
 * sidebar never links to a page that is not there; later phases add the rest.
 */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { key: 'overview', label: 'Overview', path: '/admin' },
  { key: 'orders', label: 'Orders', path: '/admin/orders', roles: ORDER_ROLES },
  { key: 'payments', label: 'Payments', path: '/admin/payments', roles: ORDER_ROLES },
  { key: 'delivery', label: 'Delivery', path: '/admin/delivery', roles: DELIVERY_ROLES },
  { key: 'stock', label: 'Stock', path: '/admin/stock', roles: STOCK_ROLES },
  { key: 'catalog', label: 'Catalog', path: '/admin/catalog', roles: CATALOG_ROLES },
  { key: 'promotions', label: 'Promotions', path: '/admin/promotions', roles: CATALOG_ROLES },
  { key: 'reviews', label: 'Reviews', path: '/admin/reviews', roles: CATALOG_ROLES },
  { key: 'customers', label: 'Customers', path: '/admin/customers', roles: CUSTOMER_ROLES },
  { key: 'staff', label: 'Staff', path: '/admin/staff', roles: STAFF_ADMIN_ROLES },
  {
    key: 'signInSettings',
    label: 'Sign-in settings',
    path: '/admin/sign-in-settings',
    roles: STAFF_ADMIN_ROLES,
  },
  { key: 'auditLog', label: 'Audit log', path: '/admin/audit-log', roles: STAFF_ADMIN_ROLES },
];

export const canOpen = (section: AdminSection, role: StaffRole): boolean =>
  !section.roles || section.roles.includes(role);

/** The sections this role may open, in sidebar order. */
export const sectionsFor = (role: StaffRole): AdminSection[] =>
  ADMIN_SECTIONS.filter((section) => canOpen(section, role));
