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

/** Pages that only ever lead a crawler to the sign-in form. */
const PERSONAL_PAGES = [ROUTES.account, ROUTES.checkout];

/**
 * Production welcomes crawlers to everything public. The staff portal is not named here, because
 * this file is the first place a stranger looks; its pages carry `noindex` instead. Any other
 * environment turns every crawler away.
 */
export default function robots(): MetadataRoute.Robots {
  if (!isIndexable()) {
    return { rules: { userAgent: EVERYONE, disallow: EVERYTHING } };
  }
  const personal = routing.locales.flatMap((locale) =>
    PERSONAL_PAGES.map((path) => localizedPath(locale, path)),
  );
  return {
    rules: { userAgent: EVERYONE, allow: EVERYTHING, disallow: [API_PATH, ...personal] },
    sitemap: absoluteUrl(SITEMAP_PATH),
  };
}
