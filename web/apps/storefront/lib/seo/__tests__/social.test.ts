import { describe, expect, it } from 'vitest';

import { brandShareImage, socialCard } from '../social';

describe('socialCard', () => {
  it('describes a page in Bangla with the brand picture', () => {
    const image = brandShareImage('bn', 'বারাকাহ বাজার');
    const card = socialCard({
      locale: 'bn',
      siteName: 'বারাকাহ বাজার',
      title: 'খেজুর',
      description: 'নরম খেজুর।',
      image,
      path: '/bn/p/dates',
    });

    const picture = {
      url: '/images/brand/share-bn.jpg',
      alt: 'বারাকাহ বাজার',
      width: 1200,
      height: 630,
    };
    expect(card).toEqual({
      openGraph: {
        type: 'website',
        siteName: 'বারাকাহ বাজার',
        locale: 'bn_BD',
        title: 'খেজুর',
        description: 'নরম খেজুর।',
        url: '/bn/p/dates',
        images: [picture],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'খেজুর',
        description: 'নরম খেজুর।',
        images: [picture],
      },
    });
  });

  it('leaves out an address and a description it was not given', () => {
    const { openGraph } = socialCard({
      locale: 'en',
      siteName: 'Barakah Bazaar',
      title: 'Dates',
      image: brandShareImage('en', 'Barakah Bazaar'),
    });

    expect(openGraph).toEqual({
      type: 'website',
      siteName: 'Barakah Bazaar',
      locale: 'en_US',
      title: 'Dates',
      images: [
        { url: '/images/brand/share-en.jpg', alt: 'Barakah Bazaar', width: 1200, height: 630 },
      ],
    });
  });
});
