import { Language, UserRole } from '../../../infra/prisma/prisma-client';
import { buildEmailLink } from './email-links';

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
