import type { MetadataRoute } from 'next';

import { routing } from '../i18n/routing';
import { localizedPath } from '../lib/seo/alternates';
import { ROUTES } from '../lib/routes';
import { absoluteUrl, isIndexable } from '../lib/site';

/** Read per request: the same build serves the test shop and the real one. */
export const dynamic = 'force-dynamic';

const EVERYONE = '*';
const EVERYTHING = '/';
const API_PATH = '/api/';
const SITEMAP_PATH = '/sitemap.xml';

/** Pages about one shopper: a sign-in form or an empty cart to a crawler. */
const PERSONAL_PAGES = [ROUTES.account, ROUTES.checkout];

/**
 * A listed shop welcomes crawlers to everything public. The staff portal is not named here,
 * because this file is the first place a stranger looks; its pages carry `noindex` instead.
 *
 * An unlisted shop lets crawlers read its pages too, since that is where they find the `noindex`
 * every one of them carries (`securePage`). Turned away here, a crawler would never see it, and
 * an address it already knew would stay in the results.
 */
export default function robots(): MetadataRoute.Robots {
  if (!isIndexable()) {
    return { rules: { userAgent: EVERYONE, allow: EVERYTHING, disallow: API_PATH } };
  }
  const personal = routing.locales.flatMap((locale) =>
    PERSONAL_PAGES.map((path) => localizedPath(locale, path)),
  );
  return {
    rules: { userAgent: EVERYONE, allow: EVERYTHING, disallow: [API_PATH, ...personal] },
    sitemap: absoluteUrl(SITEMAP_PATH),
  };
}
