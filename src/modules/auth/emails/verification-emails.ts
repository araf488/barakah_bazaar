import { Language } from '../../../infra/prisma/prisma-client';
import { EmailWords } from '../../notification/emails/email-content';
import { countIn } from '../../notification/emails/email-format';
import { renderEmail } from '../../notification/emails/email-renderer';
import { EmailMessage } from '../../notification/ports/email-sender.port';
import { AccountEmailInput, CredentialEmailInput } from './account-email';

/** Everything a verification email needs. */
export interface VerificationEmailInput extends CredentialEmailInput {
  readonly ttlHours: number;
}

export interface WelcomeEmailInput extends AccountEmailInput {
  /** The shop's front page, in the reader's language. */
  readonly shopLink: string;
}

const VERIFICATION: Readonly<Record<Language, (input: VerificationEmailInput) => EmailWords>> = {
  [Language.EN]: ({ link, code, ttlHours }) => ({
    subject: 'Confirm your email for Barakah Bazaar',
    preheader: 'One tap, and your account is ready.',
    heading: ['Almost', 'there.'],
    blocks: [
      {
        kind: 'text',
        text: 'Thank you for opening a Barakah Bazaar account. Confirm this email address to finish setting it up.',
      },
      { kind: 'button', label: 'Confirm my email', link, lead: 'Open this link:' },
      { kind: 'code', code, lead: 'Or enter this code on the confirmation page:' },
      {
        kind: 'note',
        text: `The link and the code both stop working in ${countIn(Language.EN, ttlHours)} hours.`,
      },
      {
        kind: 'note',
        text: 'If you did not open a Barakah Bazaar account, you can ignore this message. Nothing was activated.',
      },
    ],
  }),
  [Language.BN]: ({ link, code, ttlHours }) => ({
    subject: 'বারাকাহ বাজারে আপনার ইমেইল নিশ্চিত করুন',
    preheader: 'একবার চাপলেই আপনার অ্যাকাউন্ট তৈরি।',
    heading: ['প্রায়', 'হয়ে গেছে।'],
    blocks: [
      {
        kind: 'text',
        text: 'বারাকাহ বাজারে অ্যাকাউন্ট খোলার জন্য ধন্যবাদ। অ্যাকাউন্ট চালু করতে এই ইমেইল ঠিকানাটি নিশ্চিত করুন।',
      },
      { kind: 'button', label: 'আমার ইমেইল নিশ্চিত করুন', link, lead: 'এই লিংকটি খুলুন:' },
      { kind: 'code', code, lead: 'অথবা নিশ্চিত করার পাতায় এই কোডটি লিখুন:' },
      {
        kind: 'note',
        text: `লিংক আর কোড, দুটোরই মেয়াদ ${countIn(Language.BN, ttlHours)} ঘণ্টা।`,
      },
      {
        kind: 'note',
        text: 'আপনি বারাকাহ বাজারে অ্যাকাউন্ট না খুলে থাকলে এই ইমেইল উপেক্ষা করুন। কিছুই চালু হয়নি।',
      },
    ],
  }),
};

const ALREADY_REGISTERED: Readonly<Record<Language, EmailWords>> = {
  [Language.EN]: {
    subject: 'You already have a Barakah Bazaar account',
    preheader: 'No new account was created, and nothing changed.',
    heading: ['You already have', 'an account.'],
    blocks: [
      {
        kind: 'text',
        text: 'Someone tried to open a Barakah Bazaar account with this email address, and it already has one. No new account was created, and nothing about yours changed.',
      },
      {
        kind: 'text',
        text: 'If this was you, sign in with your usual password. If you do not remember it, choose "Forgot your password?" on the sign-in page.',
      },
      {
        kind: 'note',
        text: 'If this was not you, there is nothing to do. Whoever it was learned nothing about your account.',
      },
    ],
  },
  [Language.BN]: {
    subject: 'বারাকাহ বাজারে আপনার অ্যাকাউন্ট আগেই আছে',
    preheader: 'নতুন অ্যাকাউন্ট খোলা হয়নি, কিছু বদলায়ওনি।',
    heading: ['আপনার অ্যাকাউন্ট', 'আগেই আছে।'],
    blocks: [
      {
        kind: 'text',
        text: 'এই ইমেইল ঠিকানা দিয়ে কেউ বারাকাহ বাজারে অ্যাকাউন্ট খুলতে চেয়েছেন, কিন্তু এই ঠিকানায় আগেই একটি অ্যাকাউন্ট আছে। নতুন অ্যাকাউন্ট খোলা হয়নি, আপনার অ্যাকাউন্টেরও কিছু বদলায়নি।',
      },
      {
        kind: 'text',
        text: 'আপনি নিজে চেষ্টা করে থাকলে আগের পাসওয়ার্ড দিয়ে সাইন ইন করুন। পাসওয়ার্ড মনে না থাকলে সাইন ইন পাতায় "পাসওয়ার্ড ভুলে গেছেন?" বেছে নিন।',
      },
      {
        kind: 'note',
        text: 'আপনি না হয়ে থাকলে কিছু করার দরকার নেই। যিনি চেষ্টা করেছেন, তিনি আপনার অ্যাকাউন্টের কিছুই জানতে পারেননি।',
      },
    ],
  },
};

const WELCOME: Readonly<Record<Language, (input: WelcomeEmailInput) => EmailWords>> = {
  [Language.EN]: ({ shopLink }) => ({
    subject: 'Welcome to Barakah Bazaar',
    preheader: 'Your email is confirmed and your account is ready.',
    heading: ['Welcome to', 'the family.'],
    blocks: [
      { kind: 'text', text: 'Your email address is confirmed, and your account is ready to use.' },
      {
        kind: 'text',
        text: 'Save your delivery addresses once, order your groceries, and follow each order until it reaches your door.',
      },
      { kind: 'button', label: 'Start shopping', link: shopLink, lead: 'Visit the shop:' },
      {
        kind: 'note',
        text: 'If you did not open this account, choose "Forgot your password?" on the sign-in page and set a new password, so that nobody else can use it.',
      },
    ],
  }),
  [Language.BN]: ({ shopLink }) => ({
    subject: 'বারাকাহ বাজারে স্বাগতম',
    preheader: 'আপনার ইমেইল নিশ্চিত হয়েছে, অ্যাকাউন্ট তৈরি।',
    heading: ['আমাদের পরিবারে', 'স্বাগতম।'],
    blocks: [
      {
        kind: 'text',
        text: 'আপনার ইমেইল ঠিকানা নিশ্চিত হয়েছে। অ্যাকাউন্টটি এখন ব্যবহার করতে পারেন।',
      },
      {
        kind: 'text',
        text: 'ডেলিভারির ঠিকানা একবার রেখে দিন, বাজার করুন, আর অর্ডার আপনার দরজায় পৌঁছানো পর্যন্ত কোথায় আছে দেখুন।',
      },
      { kind: 'button', label: 'বাজার শুরু করুন', link: shopLink, lead: 'দোকানে যান:' },
      {
        kind: 'note',
        text: 'এই অ্যাকাউন্ট আপনি না খুলে থাকলে সাইন ইন পাতায় "পাসওয়ার্ড ভুলে গেছেন?" বেছে নিয়ে নতুন পাসওয়ার্ড দিন, তাহলে অন্য কেউ এটি ব্যবহার করতে পারবে না।',
      },
    ],
  }),
};

/**
 * The verification email: a link **and** a code, deliberately both. A link opened on the wrong
 * device does not help the person holding the right one, while six digits can be read off any screen.
 */
export const buildVerificationEmail = (input: VerificationEmailInput): EmailMessage =>
  renderEmail(input, VERIFICATION[input.language](input));

/**
 * Sent when registration is attempted against an address that already has an account.
 *
 * Carries **no token, no code and no link**. Whoever triggered this may not be the account
 * owner, and this email is the only thing they get — it must hand them nothing usable.
 */
export const buildAlreadyRegisteredEmail = (input: AccountEmailInput): EmailMessage =>
  renderEmail(input, ALREADY_REGISTERED[input.language]);

/** Sent once an address is verified. Its only link is the shop's front page: no credential. */
export const buildWelcomeEmail = (input: WelcomeEmailInput): EmailMessage =>
  renderEmail(input, WELCOME[input.language](input));
