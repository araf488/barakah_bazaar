import { Language } from '../../../infra/prisma/prisma-client';
import { EmailWords } from '../../notification/emails/email-content';
import { countIn } from '../../notification/emails/email-format';
import { renderEmail } from '../../notification/emails/email-renderer';
import { EmailMessage } from '../../notification/ports/email-sender.port';
import { AccountEmailInput, CredentialEmailInput } from './account-email';

/** Everything a reset email needs. */
export interface PasswordResetEmailInput extends CredentialEmailInput {
  readonly ttlMinutes: number;
}

const RESET: Readonly<Record<Language, (input: PasswordResetEmailInput) => EmailWords>> = {
  [Language.EN]: ({ link, code, ttlMinutes }) => ({
    subject: 'Reset your Barakah Bazaar password',
    preheader: 'Your link and code to choose a new password.',
    heading: ['Choose a new', 'password.'],
    blocks: [
      {
        kind: 'text',
        text: 'Someone asked to reset the password for your Barakah Bazaar account. If that was you, choose a new one here.',
      },
      { kind: 'button', label: 'Choose a new password', link, lead: 'Open this link:' },
      { kind: 'code', code, lead: 'Or enter this code on the reset page:' },
      {
        kind: 'note',
        text: `The link and the code both stop working in ${countIn(Language.EN, ttlMinutes)} minutes, and only the newest reset email works.`,
      },
      {
        kind: 'warning',
        title: 'If this was not you',
        text: 'Ignore this message. Your password has not changed, and it cannot be changed without this email.',
      },
    ],
  }),
  [Language.BN]: ({ link, code, ttlMinutes }) => ({
    subject: 'আপনার বারাকাহ বাজার পাসওয়ার্ড রিসেট করুন',
    preheader: 'নতুন পাসওয়ার্ড দেওয়ার লিংক আর কোড।',
    heading: ['নতুন পাসওয়ার্ড', 'বেছে নিন।'],
    blocks: [
      {
        kind: 'text',
        text: 'আপনার বারাকাহ বাজার অ্যাকাউন্টের পাসওয়ার্ড রিসেট করতে চাওয়া হয়েছে। আপনি চেয়ে থাকলে এখান থেকে নতুন পাসওয়ার্ড দিন।',
      },
      { kind: 'button', label: 'নতুন পাসওয়ার্ড দিন', link, lead: 'এই লিংকটি খুলুন:' },
      { kind: 'code', code, lead: 'অথবা রিসেট পাতায় এই কোডটি লিখুন:' },
      {
        kind: 'note',
        text: `লিংক আর কোড, দুটোরই মেয়াদ ${countIn(Language.BN, ttlMinutes)} মিনিট। শুধু সবচেয়ে নতুন রিসেট ইমেইলটি কাজ করবে।`,
      },
      {
        kind: 'warning',
        title: 'আপনি না চেয়ে থাকলে',
        text: 'এই ইমেইল উপেক্ষা করুন। আপনার পাসওয়ার্ড বদলায়নি, আর এই ইমেইল ছাড়া বদলানোও যাবে না।',
      },
    ],
  }),
};

const CHANGED: Readonly<Record<Language, EmailWords>> = {
  [Language.EN]: {
    subject: 'Your Barakah Bazaar password was changed',
    preheader: 'If this was you, there is nothing more to do.',
    heading: ['Your password', 'was changed.'],
    blocks: [
      {
        kind: 'text',
        text: 'The password for your Barakah Bazaar account was just changed. If you were signed in on other devices, they have been signed out.',
      },
      { kind: 'text', text: 'If this was you, there is nothing more to do.' },
      {
        kind: 'warning',
        title: 'If this was not you',
        text: 'Choose "Forgot your password?" on the sign-in page and set a new password straight away.',
      },
    ],
  },
  [Language.BN]: {
    subject: 'আপনার বারাকাহ বাজার পাসওয়ার্ড বদলেছে',
    preheader: 'আপনি নিজে বদলে থাকলে আর কিছু করার নেই।',
    heading: ['আপনার পাসওয়ার্ড', 'বদলেছে।'],
    blocks: [
      {
        kind: 'text',
        text: 'আপনার বারাকাহ বাজার অ্যাকাউন্টের পাসওয়ার্ড এইমাত্র বদলানো হয়েছে। অন্য কোনো ডিভাইসে সাইন ইন থাকলে সেখান থেকে সাইন আউট করা হয়েছে।',
      },
      { kind: 'text', text: 'আপনি নিজে বদলে থাকলে আর কিছু করার নেই।' },
      {
        kind: 'warning',
        title: 'আপনি না বদলে থাকলে',
        text: 'এখনই সাইন ইন পাতায় "পাসওয়ার্ড ভুলে গেছেন?" বেছে নিয়ে নতুন পাসওয়ার্ড দিন।',
      },
    ],
  },
};

/** The reset email: a link **and** a code, as the verification email does. */
export const buildPasswordResetEmail = (input: PasswordResetEmailInput): EmailMessage =>
  renderEmail(input, RESET[input.language](input));

/**
 * Sent after a password is changed, by a reset or by the signed-in change route.
 *
 * Carries **no token, no code and no link**. If the owner did not make this change, this email
 * is how they find out. It must tell them what to do without handing anything to whoever did.
 */
export const buildPasswordChangedEmail = (input: AccountEmailInput): EmailMessage =>
  renderEmail(input, CHANGED[input.language]);
