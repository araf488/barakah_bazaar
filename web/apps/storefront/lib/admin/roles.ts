// Who may open which part of the portal. Mirrors the API's `@Roles` decorators: the API is the
// authority and refuses anything this gets wrong; this only keeps staff from seeing links and
// pages that would answer 403.

export const STAFF_ROLES = ['SUPER_ADMIN', 'OPS', 'WAREHOUSE', 'MARKETING', 'SUPPORT'] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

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

/** Who edits the catalog, promotions and reviews: the API's `@Roles(SUPER_ADMIN, MARKETING)`. */
export const CATALOG_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'MARKETING'];

/** Who runs the stock: the API's `@Roles(SUPER_ADMIN, WAREHOUSE)` on `/admin/inventory`. */
export const STOCK_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'WAREHOUSE'];

export type AdminSectionKey =
  'overview' | 'orders' | 'payments' | 'stock' | 'catalog' | 'promotions' | 'reviews';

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
  { key: 'stock', label: 'Stock', path: '/admin/stock', roles: STOCK_ROLES },
  { key: 'catalog', label: 'Catalog', path: '/admin/catalog', roles: CATALOG_ROLES },
  { key: 'promotions', label: 'Promotions', path: '/admin/promotions', roles: CATALOG_ROLES },
  { key: 'reviews', label: 'Reviews', path: '/admin/reviews', roles: CATALOG_ROLES },
];

export const canOpen = (section: AdminSection, role: StaffRole): boolean =>
  !section.roles || section.roles.includes(role);

/** The sections this role may open, in sidebar order. */
export const sectionsFor = (role: StaffRole): AdminSection[] =>
  ADMIN_SECTIONS.filter((section) => canOpen(section, role));
