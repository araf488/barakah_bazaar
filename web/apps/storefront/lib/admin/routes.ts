import { productPath, ROUTES } from '../routes';

/** Every admin path. The portal has no locale prefix: its chrome is English only. */
export const ADMIN_ROUTES = {
  home: '/admin',
  signIn: '/admin/sign-in',
  verify: '/admin/sign-in/verify',
  setup: '/admin/sign-in/setup',
  /** Where the API's invitation email links (`AdminConstants.InvitationAcceptPath`). */
  acceptInvitation: '/admin/accept-invitation',
  /** The signed-in staff member's own pages. */
  account: '/admin/account',
  accountSecurity: '/admin/account/security',
  /** Answers whether the portal can draw a page now (app/admin/ready/route.ts). */
  ready: '/admin/ready',
} as const;

/**
 * Storefront pages the portal links to, in English to match the portal. Plain links, not the
 * storefront's locale-aware ones: the portal sits outside every locale.
 */
export const SHOP_ROUTES = {
  home: `/en${ROUTES.home}`,
  forgotPassword: `/en${ROUTES.forgotPassword}`,
} as const;

/** A product's page in the shop, in English. */
export const shopProductPath = (slug: string): string => `/en${productPath(slug)}`;

/** The query parameter carrying where to go after signing in. */
export const NEXT_PARAM = 'next';

/** The overview, with or without a query, or a path below it; not `/administrator`. */
const isAdminPath = (value: string): boolean =>
  value === ADMIN_ROUTES.home ||
  value.startsWith(`${ADMIN_ROUTES.home}/`) ||
  value.startsWith(`${ADMIN_ROUTES.home}?`);

/**
 * Where to go after signing in: an admin path from the `next` field, or the overview. Anything
 * outside `/admin`, or shaped like `//evil.example` or `/admin\..`, goes to the overview.
 */
export const safeAdminNext = (value: unknown): string => {
  if (
    typeof value !== 'string' ||
    value.startsWith('//') ||
    value.includes('\\') ||
    !isAdminPath(value)
  ) {
    return ADMIN_ROUTES.home;
  }
  return value;
};

const WHY_PARAM = 'why';
const TWO_STEP_ON = 'two-step-on';

/** Sign-in, for whoever has just made two-step sign-in required and so signed everyone out. */
export const afterTwoStepOn = (next: string): string =>
  `${ADMIN_ROUTES.signIn}?${new URLSearchParams({ [NEXT_PARAM]: next, [WHY_PARAM]: TWO_STEP_ON })}`;

export const isAfterTwoStepOn = (
  params: Record<string, string | string[] | undefined> | undefined,
): boolean => params?.[WHY_PARAM] === TWO_STEP_ON;

/** The sign-in page, remembering where the staff member was going. */
export const signInPathFor = (next: string): string => {
  const target = safeAdminNext(next);
  return target === ADMIN_ROUTES.home
    ? ADMIN_ROUTES.signIn
    : `${ADMIN_ROUTES.signIn}?${new URLSearchParams({ [NEXT_PARAM]: target })}`;
};
