import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import type { StorefrontLocale } from '../../i18n/messages';
import { canonicalListingPath, type ListingParams } from '../listing';
import { localizedPath, pageAlternates } from './alternates';
import { brandShareImage, socialCard, type SocialImage } from './social';

interface ListingWords {
  /** The list's name in the reader's language. */
  name: string;
  description: string;
  /** The category's own picture; the shop's share card when it has none. */
  imageUrl?: string | null | undefined;
}

/** Title, description, addresses and share card of one page of a product list. */
export const listingMetadata = async (
  locale: StorefrontLocale,
  path: string,
  list: ListingParams,
  { name, description, imageUrl }: ListingWords,
): Promise<Metadata> => {
  const t = await getTranslations({ locale });
  const siteName = t('pdp.titleSuffix');
  const heading = list.page > 1 ? t('listing.pageTitle', { name, page: list.page }) : name;
  const title = `${heading} · ${siteName}`;
  const canonical = canonicalListingPath(path, list);
  const image: SocialImage = imageUrl
    ? { url: imageUrl, alt: name }
    : brandShareImage(locale, t('metadata.shareImageAlt'));
  return {
    title,
    description,
    alternates: pageAlternates(locale, canonical),
    ...socialCard({
      locale,
      siteName,
      title,
      description,
      path: localizedPath(locale, canonical),
      image,
    }),
  };
};
