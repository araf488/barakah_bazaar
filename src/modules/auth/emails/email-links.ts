import { Language, User, UserRole } from '../../../infra/prisma/prisma-client';

/** The storefront's address prefix for each language (`localePrefix: 'always'` in its routing). */
const SHOP_PREFIXES: Readonly<Record<Language, string>> = {
  [Language.BN]: '/bn',
  [Language.EN]: '/en',
};

/** What decides the language a link opens in. */
export type EmailLinkReader = Pick<User, 'preferredLanguage' | 'role'>;

export interface EmailLinkInput {
  /** `APP_PUBLIC_BASE_URL`. Never the request's Host header, which an attacker chooses. */
  readonly baseUrl: string;
  /** The page without its language prefix, such as `/verify-email`. */
  readonly path: string;
  readonly token: string;
  readonly reader: EmailLinkReader;
}

/** Staff work in an English-only portal, so whatever their account says, their pages are English. */
const languageOf = ({ preferredLanguage, role }: EmailLinkReader): Language =>
  role === UserRole.CUSTOMER ? preferredLanguage : Language.EN;

/**
 * The link an auth email carries, opening the page in the reader's own language. Without the
 * prefix the storefront would send everybody to its default, Bangla.
 */
export const buildEmailLink = ({ baseUrl, path, token, reader }: EmailLinkInput): string =>
  `${baseUrl}${SHOP_PREFIXES[languageOf(reader)]}${path}?token=${token}`;
