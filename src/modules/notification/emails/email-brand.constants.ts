import { Language } from '../../../infra/prisma/prisma-client';

/**
 * The shop's look inside an email. The colours are the storefront's own
 * (`web/packages/tokens/src/theme.css`); an email cannot read that file, so they are repeated here
 * and nowhere else.
 */
export const EmailColours = {
  Brand: '#1a3d2b',
  BrandDark: '#0f2418',
  /** Gold on the green band. The storefront's main gold is too faint there at small sizes. */
  GoldLight: '#e0aa30',
  Page: '#faf8f2',
  Card: '#ffffff',
  Warm: '#f0ece2',
  Border: '#e4ddd0',
  Ink: '#1c1a14',
  /** Fine print. One step darker than the storefront's `subtle`, to stay readable on `Warm`. */
  Subtle: '#665d50',
  /** The storefront's footer writes in see-through white; mail clients need the mixed colour. */
  FooterText: '#b7bdba',
  FooterFaint: '#9fa7a3',
  FooterRule: '#273a2f',
} as const;

/** The logo lockup. A brand mark, so it is not translated. */
export const EmailLogo = {
  Glyph: '&#9789;',
  Wordmark: 'Barakah',
  Submark: 'Bazaar',
} as const;

/** The shop's name inside a sentence. */
export const EMAIL_SHOP_NAME: Readonly<Record<Language, string>> = {
  [Language.EN]: 'Barakah Bazaar',
  [Language.BN]: 'বারাকাহ বাজার',
};

export const EMAIL_TAGLINE: Readonly<Record<Language, string>> = {
  [Language.EN]: 'Halal. Wholesome. Home-delivered.',
  [Language.BN]: 'হালাল আর খাঁটি, আপন ঘরের যত্নে।',
};

export const EMAIL_ABOUT: Readonly<Record<Language, string>> = {
  [Language.EN]:
    "Bangladesh's halal-first destination for everyday groceries, fresh food, and health and beauty.",
  [Language.BN]:
    'নিজের পরিবারের জন্য যা বেছে নিই, আপনার পরিবারের জন্যও ঠিক তা-ই। রোজকার বাজার, তাজা খাবার আর যত্নের পণ্য পৌঁছে যায় আপনার দরজায়।',
};

/** The shop's domain has no mailbox, so whoever answers one of these has to know it goes nowhere. */
export const EMAIL_AUTOMATIC: Readonly<Record<Language, string>> = {
  [Language.EN]: 'Automatic message. Answers are not read.',
  [Language.BN]: 'স্বয়ংক্রিয় ইমেইল। এর উত্তর কেউ পড়ে না।',
};

export const EMAIL_PLACE: Readonly<Record<Language, string>> = {
  [Language.EN]: 'Dhaka, Bangladesh',
  [Language.BN]: 'ঢাকা, বাংলাদেশ',
};

export const EMAIL_HELLO: Readonly<Record<Language, string>> = {
  [Language.EN]: 'Hello',
  [Language.BN]: 'হ্যালো',
};

export const EMAIL_LANG_CODE: Readonly<Record<Language, string>> = {
  [Language.EN]: 'en',
  [Language.BN]: 'bn',
};

/** Fonts already on the reader's device; an email loads none. */
export const EMAIL_BODY_FONT: Readonly<Record<Language, string>> = {
  [Language.EN]: 'Arial,Helvetica,sans-serif',
  [Language.BN]:
    "'Hind Siliguri','Noto Sans Bengali','Bangla Sangam MN','Nirmala UI',Vrinda,sans-serif",
};

/** The storefront's headings are a serif; Georgia is the one every mail client has. */
export const EMAIL_HEADING_FONT: Readonly<Record<Language, string>> = {
  [Language.EN]: "Georgia,'Times New Roman',serif",
  [Language.BN]: EMAIL_BODY_FONT[Language.BN],
};
