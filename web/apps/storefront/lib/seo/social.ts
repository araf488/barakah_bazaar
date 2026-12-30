import type { Metadata } from 'next';

import type { StorefrontLocale } from '../../i18n/messages';

/** Open Graph names a language with its country. */
const SOCIAL_LOCALES: Record<StorefrontLocale, string> = { bn: 'bn_BD', en: 'en_US' };

const SHARE_IMAGE = { width: 1200, height: 630 } as const;

export interface SocialImage {
  url: string;
  alt: string;
  width?: number;
  height?: number;
}

/** The brand picture a link shows in Messenger, WhatsApp or Facebook, with its words drawn in. */
export const brandShareImage = (locale: StorefrontLocale, alt: string): SocialImage => ({
  url: `/images/brand/share-${locale}.jpg`,
  alt,
  ...SHARE_IMAGE,
});

interface SocialCard {
  locale: StorefrontLocale;
  siteName: string;
  title: string;
  description?: string | undefined;
  image: SocialImage;
  /** The page's canonical path. Left out by the layout, whose card stands in for many pages. */
  path?: string;
}

/**
 * How a shared link looks. Next replaces the whole card when a page sets its own, so every page
 * that does builds it here, complete.
 */
export const socialCard = (card: SocialCard): Pick<Metadata, 'openGraph' | 'twitter'> => {
  const { locale, siteName, title, description, image, path } = card;
  const words = { title, ...(description ? { description } : {}) };
  return {
    openGraph: {
      type: 'website',
      siteName,
      locale: SOCIAL_LOCALES[locale],
      ...words,
      ...(path ? { url: path } : {}),
      images: [image],
    },
    twitter: { card: 'summary_large_image', ...words, images: [image] },
  };
};
