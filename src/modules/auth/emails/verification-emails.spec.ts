import { Language } from '../../../infra/prisma/prisma-client';
import {
  buildAlreadyRegisteredEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
} from './verification-emails';

const LINK = 'https://shop.example.com/en/verify-email?token=abc123';
const CODE = '481920';
const BN_LINK = 'https://shop.example.com/bn/verify-email?token=abc123';

const reader = { to: 'shopper@example.com', fullName: 'Aisha Rahman', language: Language.EN };
const bnReader = { ...reader, fullName: 'আয়েশা রহমান', language: Language.BN };

describe('verification emails', () => {
  describe('buildVerificationEmail', () => {
    const message = buildVerificationEmail({ ...reader, link: LINK, code: CODE, ttlHours: 24 });
    const bangla = buildVerificationEmail({
      ...bnReader,
      link: BN_LINK,
      code: CODE,
      ttlHours: 24,
    });

    it('carries both the link and the code, because either one may be the only usable path', () => {
      expect(message.to).toBe('shopper@example.com');
      expect(message.subject).toBe('Confirm your email for Barakah Bazaar');
      expect(message.body).toContain(`Open this link:\n${LINK}\n`);
      expect(message.body).toContain(`Or enter this code on the confirmation page:\n${CODE}\n`);
      expect(message.html).toContain(`href="${LINK}"`);
      expect(message.html).toContain(`>${CODE}<`);
    });

    it('states how long it is good for', () => {
      expect(message.body).toContain('both stop working in 24 hours.');
      expect(message.html).toContain('both stop working in 24 hours.');
    });

    it('greets by first name only', () => {
      expect(message.body.startsWith('Hello Aisha,')).toBe(true);
      expect(message.body).not.toContain('Rahman');
    });

    it('says the same in Bangla, and leaves the code in digits the form can read', () => {
      expect(bangla.subject).toBe('বারাকাহ বাজারে আপনার ইমেইল নিশ্চিত করুন');
      expect(bangla.body.startsWith('হ্যালো আয়েশা,')).toBe(true);
      expect(bangla.body).toContain(`এই লিংকটি খুলুন:\n${BN_LINK}\n`);
      expect(bangla.body).toContain(`অথবা নিশ্চিত করার পাতায় এই কোডটি লিখুন:\n${CODE}\n`);
      expect(bangla.body).toContain('দুটোরই মেয়াদ ২৪ ঘণ্টা।');
      expect(bangla.html).toContain(`href="${BN_LINK}"`);
    });
  });

  describe('buildAlreadyRegisteredEmail', () => {
    // The load-bearing assertion of this whole template: whoever triggered it may not be the
    // account owner, so it must hand them nothing they could use.
    it.each([
      ['English', reader],
      ['Bangla', bnReader],
    ])('carries no credential and no link of any kind in %s', (_language, input) => {
      const message = buildAlreadyRegisteredEmail(input);
      const whole = `${message.body}${message.html ?? ''}`;

      expect(whole).not.toMatch(/token=|http|verify-email/i);
      expect(whole).not.toMatch(/\d{6}/);
    });

    it('tells the reader what to do instead', () => {
      const message = buildAlreadyRegisteredEmail(reader);

      expect(message.subject).toBe('You already have a Barakah Bazaar account');
      expect(message.body).toContain('sign in with your usual password');
      expect(message.body).toContain('No new account was created');
    });

    it('says so in Bangla to a Bangla reader', () => {
      const message = buildAlreadyRegisteredEmail(bnReader);

      expect(message.subject).toBe('বারাকাহ বাজারে আপনার অ্যাকাউন্ট আগেই আছে');
      expect(message.body).toContain('আগের পাসওয়ার্ড দিয়ে সাইন ইন করুন');
    });
  });

  describe('buildWelcomeEmail', () => {
    it('welcomes the customer and links to the shop, with no credential', () => {
      const message = buildWelcomeEmail({ ...reader, shopLink: 'https://shop.example.com/en' });

      expect(message.subject).toBe('Welcome to Barakah Bazaar');
      expect(message.body).toContain('Your email address is confirmed');
      expect(message.body).toContain('Visit the shop:\nhttps://shop.example.com/en\n');
      expect(message.html).toContain('href="https://shop.example.com/en"');
      expect(`${message.body}${message.html ?? ''}`).not.toMatch(/token=|\d{6}/);
    });

    it('does so in Bangla', () => {
      const message = buildWelcomeEmail({ ...bnReader, shopLink: 'https://shop.example.com/bn' });

      expect(message.subject).toBe('বারাকাহ বাজারে স্বাগতম');
      expect(message.body).toContain('দোকানে যান:\nhttps://shop.example.com/bn\n');
    });
  });

  // The shop's domain has no mailbox: an answer would never be read.
  it.each([
    buildVerificationEmail({ ...reader, link: LINK, code: CODE, ttlHours: 24 }),
    buildAlreadyRegisteredEmail(reader),
    buildWelcomeEmail({ ...reader, shopLink: 'https://shop.example.com/en' }),
  ])('never asks for a reply: $subject', ({ body }) => {
    expect(body.toLowerCase()).not.toContain('reply');
  });
});
