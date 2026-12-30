import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import type { StorefrontLocale } from '../../i18n/messages';
import { localizedPath, pageAlternates } from '../seo/alternates';
import { brandShareImage, socialCard } from '../seo/social';

/** Title, description, addresses and share card of a policy page or the contact page. */
export const policyMetadata = async (
  locale: StorefrontLocale,
  path: string,
  words: { title: string; description: string },
): Promise<Metadata> => {
  const t = await getTranslations({ locale });
  const siteName = t('pdp.titleSuffix');
  const title = `${words.title} · ${siteName}`;
  const { description } = words;
  return {
    title,
    description,
    alternates: pageAlternates(locale, path),
    ...socialCard({
      locale,
      siteName,
      title,
      description,
      path: localizedPath(locale, path),
      image: brandShareImage(locale, t('metadata.shareImageAlt')),
    }),
  };
};
