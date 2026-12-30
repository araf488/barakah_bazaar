import { defineRouting } from 'next-intl/routing';
import { APP_LOCALES, DEFAULT_LOCALE } from '@barakah/ui';

/**
 * Every storefront URL carries its locale: `/bn/...` (the default) or `/en/...`. `always`
 * rather than `as-needed`, so a shared link never changes language for the person who opens
 * it. The backend's email links carry the reader's locale too; an unprefixed address, such as
 * one in an email sent before they did, is redirected with the query string intact.
 *
 * `localeDetection: false`: `/` always opens Bangla. Most phones in Bangladesh run with an
 * English system language, so honouring `Accept-Language` would make English the de facto
 * default for the audience the storefront is Bangla-first for. The header toggle switches.
 *
 * `alternateLinks: false`: next-intl would announce the other language of every page, private ones
 * included, query string and all. The pages meant for search name theirs (lib/seo/alternates.ts).
 */
export const routing = defineRouting({
  locales: APP_LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'always',
  localeDetection: false,
  alternateLinks: false,
});
