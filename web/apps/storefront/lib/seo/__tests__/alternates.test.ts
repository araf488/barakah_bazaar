import { describe, expect, it } from 'vitest';

import { languageAddresses, localizedPath, pageAlternates } from '../alternates';

describe('page addresses', () => {
  it('puts the locale first, with no trailing slash on the home page', () => {
    expect(localizedPath('bn', '/')).toBe('/bn');
    expect(localizedPath('en', '/p/ajwa-dates')).toBe('/en/p/ajwa-dates');
  });

  it('names itself, the other language, and Bangla for everyone else', () => {
    expect(pageAlternates('en', '/p/ajwa-dates')).toEqual({
      canonical: '/en/p/ajwa-dates',
      languages: {
        bn: '/bn/p/ajwa-dates',
        en: '/en/p/ajwa-dates',
        'x-default': '/bn/p/ajwa-dates',
      },
    });
  });

  it('writes full addresses where the format needs them', () => {
    expect(languageAddresses('/', (path) => `https://shop.example.test${path}`)).toEqual({
      bn: 'https://shop.example.test/bn',
      en: 'https://shop.example.test/en',
      'x-default': 'https://shop.example.test/bn',
    });
  });
});
