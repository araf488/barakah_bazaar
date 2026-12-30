import { hasLocale } from 'next-intl';

import type { StorefrontLocale } from '../../i18n/messages';
import { routing } from '../../i18n/routing';
import { COOKIE_BASE, type CookieWriter } from '../auth/cookies';
import { ROUTES } from '../routes';

/** The language the shopper left to pay in. The provider's page sends them back without one. */
export const RETURN_LOCALE_COOKIE = 'bb_pay_locale';

/** Longer than any payment stays open; after it the result page opens in the default language. */
export const RETURN_LOCALE_MAX_AGE_SECONDS = 2 * 60 * 60;

export const rememberReturnLocale = (jar: CookieWriter, locale: StorefrontLocale): void => {
  jar.set(RETURN_LOCALE_COOKIE, locale, {
    ...COOKIE_BASE,
    maxAge: RETURN_LOCALE_MAX_AGE_SECONDS,
  });
};

/**
 * The language to open the payment result in, for the one address that arrives without it.
 * `undefined` for every other page, and when nothing was remembered: the usual default then holds.
 */
export const returnLocaleFor = (
  pathname: string,
  remembered: string | undefined,
): StorefrontLocale | undefined =>
  pathname === ROUTES.paymentResult && hasLocale(routing.locales, remembered)
    ? remembered
    : undefined;
