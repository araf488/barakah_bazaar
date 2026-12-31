/**
 * Every storefront path, locale-free: the i18n `Link` adds `/bn` or `/en`. Pages that are not
 * built yet are listed too, so links point at their final address from the start.
 */
export const ROUTES = {
  home: '/',
  products: '/products',
  search: '/search',
  offers: '/offers',
  fresh: '/fresh',
  signIn: '/sign-in',
  register: '/register',
  account: '/account',
  orders: '/account/orders',
  security: '/account/security',
  reviews: '/account/reviews',
  wishlist: '/account/wishlist',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  verifyEmail: '/verify-email',
  checkout: '/checkout',
  /** An order placed without an account. The order messages link here (`buildGuestOrderLink` in the API). */
  trackOrder: '/track-order',
  privacy: '/privacy',
  terms: '/terms',
  refunds: '/refunds',
  contact: '/contact',
  /** Where the API's payment return route sends the browser (PaymentConstants.ResultPath). */
  paymentResult: '/checkout/payment-result',
} as const;

export type LivePage =
  | 'category'
  | 'product'
  | 'offers'
  | 'fresh'
  | 'signIn'
  | 'register'
  | 'account'
  | 'orders'
  | 'security'
  | 'reviews'
  | 'wishlist'
  | 'checkout'
  | 'trackOrder'
  | 'privacy'
  | 'terms'
  | 'refunds'
  | 'contact';

/**
 * Which pages exist today. A link is rendered only when its destination does, so the shell never
 * sends a visitor to a 404 (antislop R-24). Flip an entry in the same change that ships the page.
 * Tests may override entries; production code only reads them.
 */
export const LIVE_PAGES: Record<LivePage, boolean> = {
  category: true,
  product: true,
  offers: true,
  fresh: false,
  signIn: true,
  register: true,
  account: true,
  orders: true,
  security: true,
  reviews: true,
  wishlist: true,
  checkout: true,
  trackOrder: true,
  privacy: true,
  terms: true,
  refunds: true,
  contact: true,
};

/** One of the shopper's orders: its history, items and the cancel button while allowed. */
export const orderPath = (orderId: string): string =>
  `${ROUTES.orders}/${encodeURIComponent(orderId)}`;

/** The page a just-placed order opens on. */
export const orderPlacedPath = (orderId: string): string =>
  `${ROUTES.checkout}/placed/${encodeURIComponent(orderId)}`;

/** Where one unpaid order is paid. The order emails link here (`buildOrderPaymentLink` in the API). */
export const orderPayPath = (orderId: string): string =>
  `${ROUTES.checkout}/pay/${encodeURIComponent(orderId)}`;

/** The checkout with the delivery details of somebody without an account open to change. */
export const EDIT_DETAILS = 'details';
export const GUEST_DETAILS_EDIT_PATH = `${ROUTES.checkout}?edit=${EDIT_DETAILS}`;

/** What every category page's address starts with. */
export const CATEGORY_PATH_PREFIX = '/c/';

export const categoryPath = (slug: string): string =>
  `${CATEGORY_PATH_PREFIX}${encodeURIComponent(slug)}`;

export const productPath = (slug: string): string => `/p/${encodeURIComponent(slug)}`;
