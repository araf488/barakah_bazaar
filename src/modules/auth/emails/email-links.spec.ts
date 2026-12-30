import { Language, UserRole } from '../../../infra/prisma/prisma-client';
import {
  buildEmailLink,
  buildOrderLink,
  buildOrderPaymentLink,
  buildReviewsLink,
  buildShopLink,
  emailLanguageOf,
} from './email-links';

const linkFor = (preferredLanguage: Language, role: UserRole = UserRole.CUSTOMER): string =>
  buildEmailLink({
    baseUrl: 'https://shop.example.com',
    path: '/verify-email',
    token: 'abc_-9',
    reader: { preferredLanguage, role },
  });

describe('buildEmailLink', () => {
  it('opens an English customer’s page in English', () => {
    expect(linkFor(Language.EN)).toBe('https://shop.example.com/en/verify-email?token=abc_-9');
  });

  it('opens a Bangla customer’s page in Bangla', () => {
    expect(linkFor(Language.BN)).toBe('https://shop.example.com/bn/verify-email?token=abc_-9');
  });

  it.each([
    UserRole.SUPER_ADMIN,
    UserRole.OPS,
    UserRole.WAREHOUSE,
    UserRole.MARKETING,
    UserRole.SUPPORT,
  ])('opens a page for %s in English, whatever the account says', (role) => {
    expect(linkFor(Language.BN, role)).toBe(
      'https://shop.example.com/en/verify-email?token=abc_-9',
    );
  });
});

describe('buildShopLink', () => {
  it.each([
    [Language.EN, 'https://shop.example.com/en'],
    [Language.BN, 'https://shop.example.com/bn'],
  ])('opens the front page in %s', (preferredLanguage, link) => {
    expect(
      buildShopLink({
        baseUrl: 'https://shop.example.com',
        reader: { preferredLanguage, role: UserRole.CUSTOMER },
      }),
    ).toBe(link);
  });
});

describe('buildOrderLink', () => {
  it.each([
    [Language.EN, 'https://shop.example.com/en/account/orders/ord-1'],
    [Language.BN, 'https://shop.example.com/bn/account/orders/ord-1'],
  ])('opens the customer’s order in %s', (language, link) => {
    expect(
      buildOrderLink({ baseUrl: 'https://shop.example.com', language, orderId: 'ord-1' }),
    ).toBe(link);
  });
});

describe('buildOrderPaymentLink', () => {
  it.each([
    [Language.EN, 'https://shop.example.com/en/checkout/pay/ord-1'],
    [Language.BN, 'https://shop.example.com/bn/checkout/pay/ord-1'],
  ])('opens the payment page of the order in %s', (language, link) => {
    expect(
      buildOrderPaymentLink({ baseUrl: 'https://shop.example.com', language, orderId: 'ord-1' }),
    ).toBe(link);
  });
});

describe('buildReviewsLink', () => {
  it.each([
    [Language.EN, 'https://shop.example.com/en/account/reviews'],
    [Language.BN, 'https://shop.example.com/bn/account/reviews'],
  ])('opens the customer’s reviews in %s', (language, link) => {
    expect(buildReviewsLink({ baseUrl: 'https://shop.example.com', language })).toBe(link);
  });
});

describe('emailLanguageOf', () => {
  it('writes to a customer in the language they chose, and to staff in English', () => {
    const inBangla = { preferredLanguage: Language.BN };

    expect(emailLanguageOf({ ...inBangla, role: UserRole.CUSTOMER })).toBe('BN');
    expect(emailLanguageOf({ ...inBangla, role: UserRole.WAREHOUSE })).toBe('EN');
  });
});
