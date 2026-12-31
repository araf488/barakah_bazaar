import { Language, User, UserRole } from '../../../infra/prisma/prisma-client';

/** The storefront's address prefix for each language (`localePrefix: 'always'` in its routing). */
const SHOP_PREFIXES: Readonly<Record<Language, string>> = {
  [Language.BN]: '/bn',
  [Language.EN]: '/en',
};

/** Where the storefront shows one of the customer's orders. */
const ORDER_PAGE = '/account/orders';

/** Where the storefront takes the payment for one order. */
const PAYMENT_PAGE = '/checkout/pay';

/** Where the storefront shows an order to whoever has its number and phone number. */
const TRACK_PAGE = '/track-order';

/** Where the storefront collects a customer's reviews of what was delivered to them. */
const REVIEWS_PAGE = '/account/reviews';

/** What decides the language an email is written in, and the language its link opens in. */
export type EmailLinkReader = Pick<User, 'preferredLanguage' | 'role'>;

export interface ShopLinkInput {
  /** `APP_PUBLIC_BASE_URL`. Never the request's Host header, which an attacker chooses. */
  readonly baseUrl: string;
  readonly reader: EmailLinkReader;
}

export interface EmailLinkInput extends ShopLinkInput {
  /** The page without its language prefix, such as `/verify-email`. */
  readonly path: string;
  readonly token: string;
}

/** Staff work in an English-only portal, so whatever their account says, theirs is English. */
export const emailLanguageOf = ({ preferredLanguage, role }: EmailLinkReader): Language =>
  role === UserRole.CUSTOMER ? preferredLanguage : Language.EN;

export interface OrderLinkInput {
  readonly baseUrl: string;
  /** The language the email was recorded in, so a retried email opens the page it always meant to. */
  readonly language: Language;
  readonly orderId: string;
}

/** The customer's own page for an order. It asks them to sign in, so the address is no credential. */
export const buildOrderLink = ({ baseUrl, language, orderId }: OrderLinkInput): string =>
  `${baseUrl}${SHOP_PREFIXES[language]}${ORDER_PAGE}/${orderId}`;

/** The page an unpaid order is paid on. It asks for a sign-in too, and starts nothing by itself. */
export const buildOrderPaymentLink = ({ baseUrl, language, orderId }: OrderLinkInput): string =>
  `${baseUrl}${SHOP_PREFIXES[language]}${PAYMENT_PAGE}/${orderId}`;

/** The page a guest follows and pays their order on. It asks for the phone number too. */
export const buildGuestOrderLink = ({
  baseUrl,
  language,
  orderNumber,
}: Omit<OrderLinkInput, 'orderId'> & { readonly orderNumber: string }): string =>
  `${baseUrl}${SHOP_PREFIXES[language]}${TRACK_PAGE}?order=${encodeURIComponent(orderNumber)}`;

/** The customer's own reviews page: every delivered product of theirs that still waits for one. */
export const buildReviewsLink = ({ baseUrl, language }: Omit<OrderLinkInput, 'orderId'>): string =>
  `${baseUrl}${SHOP_PREFIXES[language]}${REVIEWS_PAGE}`;

/**
 * The shop's front page in the reader's own language. Without the prefix the storefront would send
 * everybody to its default, Bangla.
 */
export const buildShopLink = ({ baseUrl, reader }: ShopLinkInput): string =>
  `${baseUrl}${SHOP_PREFIXES[emailLanguageOf(reader)]}`;

/** The link an auth email carries, with the credential in its query. */
export const buildEmailLink = ({ path, token, ...shop }: EmailLinkInput): string =>
  `${buildShopLink(shop)}${path}?token=${token}`;
