import { color } from '@barakah/tokens';
import type { MetadataRoute } from 'next';

import en from '../messages/en.json';
import bn from '../messages/bn.json';
import { routing } from '../i18n/routing';
import { BRAND_LOGO_PATH } from '../lib/seo/jsonLd';

const PNG = 'image/png';

/**
 * The name and icon a phone uses when a customer keeps the shop on their home screen. It opens as
 * an ordinary browser tab: paying leaves for the provider's site and comes back, which needs one.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${bn.pdp.titleSuffix} · ${en.pdp.titleSuffix}`,
    short_name: bn.pdp.titleSuffix,
    description: bn.metadata.description,
    lang: routing.defaultLocale,
    start_url: `/${routing.defaultLocale}`,
    display: 'browser',
    background_color: color.cream,
    theme_color: color.brand,
    icons: [
      { src: '/images/brand/icon-192.png', sizes: '192x192', type: PNG },
      { src: BRAND_LOGO_PATH, sizes: '512x512', type: PNG },
      {
        src: '/images/brand/icon-maskable-512.png',
        sizes: '512x512',
        type: PNG,
        purpose: 'maskable',
      },
    ],
  };
}
