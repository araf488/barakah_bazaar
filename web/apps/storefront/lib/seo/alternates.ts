import type { Metadata } from 'next';

import type { StorefrontLocale } from '../../i18n/messages';
import { routing } from '../../i18n/routing';
import { ROUTES } from '../routes';

/** The language search engines show a reader whose own is neither of ours. */
const OTHER_LANGUAGES = 'x-default';

/** `/bn` for the home page, `/bn/p/ajwa-dates` for the rest. */
export const localizedPath = (locale: StorefrontLocale, path: string): string =>
  path === ROUTES.home ? `/${locale}` : `/${locale}${path}`;

/** One page's address in each language, made absolute by `toUrl` where the format needs it. */
export const languageAddresses = (
  path: string,
  toUrl: (localized: string) => string = (localized) => localized,
): Record<string, string> => ({
  ...Object.fromEntries(
    routing.locales.map((locale) => [locale, toUrl(localizedPath(locale, path))]),
  ),
  [OTHER_LANGUAGES]: toUrl(localizedPath(routing.defaultLocale, path)),
});

/**
 * A page's one address and its other language. Query strings are left out on purpose: a filtered
 * home page or a longer list of reviews is the same page. Only pages meant for search use this.
 */
export const pageAlternates = (
  locale: StorefrontLocale,
  path: string,
): NonNullable<Metadata['alternates']> => ({
  canonical: localizedPath(locale, path),
  languages: languageAddresses(path),
});
