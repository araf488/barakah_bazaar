import { Language } from '../../../infra/prisma/prisma-client';
import type { OrderForEmail } from '../../order/order.repository';
import { EmailBlock } from './email-content';
import { moneyIn } from './email-format';
import { OpeningsByLanguage, OrderEmailInput, isCash, isPaid, seeOrder } from './order-email-parts';

/** Whether the reader has to have cash at the door, and how much. */
const atTheDoor = (order: OrderForEmail, language: Language): string => {
  const words = AT_THE_DOOR[language];
  return isCash(order) && !isPaid(order)
    ? words.cash(moneyIn(language, order.totalPoysha))
    : words.paid;
};

const AT_THE_DOOR: Readonly<Record<Language, { paid: string; cash: (total: string) => string }>> = {
  [Language.EN]: {
    paid: 'It is already paid, so there is nothing to pay at the door.',
    cash: (total) => `Please have ${total} in cash ready.`,
  },
  [Language.BN]: {
    paid: 'টাকা আগেই পরিশোধ হয়েছে, দরজায় কিছু দিতে হবে না।',
    cash: (total) => `দয়া করে নগদ ${total} হাতের কাছে রাখুন।`,
  },
};

export const ON_THE_WAY: OpeningsByLanguage = {
  [Language.EN]: ({ order, orderLink }) => ({
    subject: `Order ${order.orderNumber} is on the way`,
    preheader: atTheDoor(order, Language.EN),
    heading: ['Your order', 'is on the way.'],
    blocks: [
      {
        kind: 'text',
        text: `A rider has your order and is on the way. ${atTheDoor(order, Language.EN)}`,
      },
      seeOrder(Language.EN, orderLink),
    ],
  }),
  [Language.BN]: ({ order, orderLink }) => ({
    subject: `অর্ডার ${order.orderNumber} পথে আছে`,
    preheader: atTheDoor(order, Language.BN),
    heading: ['আপনার অর্ডার', 'পথে আছে।'],
    blocks: [
      {
        kind: 'text',
        text: `রাইডার আপনার অর্ডার নিয়ে আসছেন। ${atTheDoor(order, Language.BN)}`,
      },
      seeOrder(Language.BN, orderLink),
    ],
  }),
};

const THANKS: Readonly<Record<Language, { only: string; askReview: string }>> = {
  [Language.EN]: {
    only: 'Thank you for shopping with us.',
    askReview: 'Thank you for shopping with us. Tell other shoppers how it was.',
  },
  [Language.BN]: {
    only: 'কেনাকাটার জন্য ধন্যবাদ।',
    askReview: 'কেনাকাটার জন্য ধন্যবাদ। পণ্যগুলো কেমন লাগল, অন্য ক্রেতাদের জানান।',
  },
};

const REVIEW: Readonly<Record<Language, { text: string; label: string; lead: string }>> = {
  [Language.EN]: {
    text: 'How was it? A short review helps other shoppers choose.',
    label: 'Write a review',
    lead: 'Write a review here:',
  },
  [Language.BN]: {
    text: 'পণ্যগুলো কেমন লাগল? আপনার ছোট একটি রিভিউ অন্য ক্রেতাদের বেছে নিতে সাহায্য করবে।',
    label: 'রিভিউ লিখুন',
    lead: 'এখানে রিভিউ লিখুন:',
  },
};

/** Asks for a review, which takes an account; a guest gets their order's page instead. */
const whatNext = (
  language: Language,
  { orderLink, reviewLink }: OrderEmailInput,
): readonly EmailBlock[] => {
  if (reviewLink === null) {
    return [seeOrder(language, orderLink)];
  }
  const { text, label, lead } = REVIEW[language];
  return [
    { kind: 'text', text },
    { kind: 'button', label, link: reviewLink, lead },
  ];
};

export const DELIVERED: OpeningsByLanguage = {
  [Language.EN]: (input) => ({
    subject: `Order ${input.order.orderNumber} was delivered`,
    preheader: THANKS[Language.EN][input.reviewLink === null ? 'only' : 'askReview'],
    heading: ['Your order', 'has arrived.'],
    blocks: [
      {
        kind: 'text',
        text: 'Your order was handed over. Thank you for shopping at Barakah Bazaar.',
      },
      ...whatNext(Language.EN, input),
    ],
  }),
  [Language.BN]: (input) => ({
    subject: `অর্ডার ${input.order.orderNumber} পৌঁছে গেছে`,
    preheader: THANKS[Language.BN][input.reviewLink === null ? 'only' : 'askReview'],
    heading: ['আপনার অর্ডার', 'পৌঁছে গেছে।'],
    blocks: [
      {
        kind: 'text',
        text: 'আপনার অর্ডার পৌঁছে দেওয়া হয়েছে। বারাকাহ বাজারে কেনাকাটার জন্য ধন্যবাদ।',
      },
      ...whatNext(Language.BN, input),
    ],
  }),
};
