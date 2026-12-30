import { Language } from '../../../infra/prisma/prisma-client';
import { EmailWords } from '../../notification/emails/email-content';
import { renderEmail } from '../../notification/emails/email-renderer';
import { EmailMessage } from '../../notification/ports/email-sender.port';
import { AccountEmailInput } from './account-email';

/** Everything the changed-number email needs. */
export interface PhoneChangedEmailInput extends AccountEmailInput {
  /** The last digits of the NEW number; the full number is never mailed. */
  readonly lastDigits: string;
}

const LINKED: Readonly<Record<Language, (lastDigits: string) => EmailWords>> = {
  [Language.EN]: (lastDigits) => ({
    subject: 'A phone number was linked to your account',
    preheader: 'It can now be used to sign in.',
    heading: ['Phone number', 'linked.'],
    blocks: [
      {
        kind: 'text',
        text: `Your Barakah Bazaar account now has a verified phone number, ending in ${lastDigits}. It can be used to sign in.`,
      },
      { kind: 'text', text: 'If this was you, there is nothing more to do.' },
      {
        kind: 'warning',
        title: 'If this was not you',
        text: 'Choose "Forgot your password?" on the sign-in page and set a new password straight away. Resetting your password also stops this number signing you in.',
      },
    ],
  }),
  [Language.BN]: (lastDigits) => ({
    subject: 'আপনার অ্যাকাউন্টে একটি ফোন নম্বর যুক্ত হয়েছে',
    preheader: 'এই নম্বর দিয়ে এখন সাইন ইন করা যাবে।',
    heading: ['ফোন নম্বর', 'যুক্ত হয়েছে।'],
    blocks: [
      {
        kind: 'text',
        text: `আপনার বারাকাহ বাজার অ্যাকাউন্টে একটি যাচাই করা ফোন নম্বর যুক্ত হয়েছে, যার শেষ অঙ্কগুলো ${lastDigits}। এই নম্বর দিয়ে সাইন ইন করা যাবে।`,
      },
      { kind: 'text', text: 'আপনি নিজে করে থাকলে আর কিছু করার নেই।' },
      {
        kind: 'warning',
        title: 'আপনি না করে থাকলে',
        text: 'এখনই সাইন ইন পাতায় "পাসওয়ার্ড ভুলে গেছেন?" বেছে নিয়ে নতুন পাসওয়ার্ড দিন। পাসওয়ার্ড রিসেট করলে এই নম্বর দিয়ে আর সাইন ইন করা যাবে না।',
      },
    ],
  }),
};

/**
 * Sent to the account's email after every successful link of a verified number: a first link,
 * a replacement, or a legacy number now proved. Each one adds a way to sign in.
 *
 * Carries **no code, no link and no full number**: if the owner did not make this change,
 * this email is how they find out, and it must not hand anything to whoever did. It says that
 * a password reset takes the number out of sign-in, because that is what a reset now does.
 */
export const buildPhoneChangedEmail = (input: PhoneChangedEmailInput): EmailMessage =>
  renderEmail(input, LINKED[input.language](input.lastDigits));
