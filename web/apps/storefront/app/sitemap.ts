import type { MetadataRoute } from 'next';

import { routing } from '../i18n/routing';
import { fetchAllProductSlugs } from '../lib/api/catalog';
import { languageAddresses, localizedPath } from '../lib/seo/alternates';
import { productPath, ROUTES } from '../lib/routes';
import { absoluteUrl } from '../lib/site';

/** Built per request from the running catalog, never from whatever answered during the build. */
export const dynamic = 'force-dynamic';

/** Both language addresses of one page, each naming the other. */
const entriesFor = (path: string): MetadataRoute.Sitemap => {
  const languages = languageAddresses(path, absoluteUrl);
  return routing.locales.map((locale) => ({
    url: absoluteUrl(localizedPath(locale, path)),
    alternates: { languages },
  }));
};

/** The shop's own words about itself, which people look up by name. */
const ABOUT_THE_SHOP = [ROUTES.contact, ROUTES.refunds, ROUTES.terms, ROUTES.privacy];

/** The home page, every published product and the policy pages, in both languages. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const slugs = await fetchAllProductSlugs();
  return [ROUTES.home, ...slugs.map(productPath), ...ABOUT_THE_SHOP].flatMap(entriesFor);
}
