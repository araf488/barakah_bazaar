import { Language } from '../../../infra/prisma/prisma-client';
import type { OrderForEmail } from '../../order/order.repository';
import { moneyIn } from './email-format';
import { OpeningsByLanguage, isCash, isPaid, seeOrder } from './order-email-parts';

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

export const DELIVERED: OpeningsByLanguage = {
  [Language.EN]: ({ order, reviewLink }) => ({
    subject: `Order ${order.orderNumber} was delivered`,
    preheader: 'Thank you for shopping with us. Tell other shoppers how it was.',
    heading: ['Your order', 'has arrived.'],
    blocks: [
      {
        kind: 'text',
        text: 'Your order was handed over. Thank you for shopping at Barakah Bazaar.',
      },
      {
        kind: 'text',
        text: 'How was it? A short review helps other shoppers choose.',
      },
      {
        kind: 'button',
        label: 'Write a review',
        link: reviewLink,
        lead: 'Write a review here:',
      },
    ],
  }),
  [Language.BN]: ({ order, reviewLink }) => ({
    subject: `অর্ডার ${order.orderNumber} পৌঁছে গেছে`,
    preheader: 'কেনাকাটার জন্য ধন্যবাদ। পণ্যগুলো কেমন লাগল, অন্য ক্রেতাদের জানান।',
    heading: ['আপনার অর্ডার', 'পৌঁছে গেছে।'],
    blocks: [
      {
        kind: 'text',
        text: 'আপনার অর্ডার পৌঁছে দেওয়া হয়েছে। বারাকাহ বাজারে কেনাকাটার জন্য ধন্যবাদ।',
      },
      {
        kind: 'text',
        text: 'পণ্যগুলো কেমন লাগল? আপনার ছোট একটি রিভিউ অন্য ক্রেতাদের বেছে নিতে সাহায্য করবে।',
      },
      {
        kind: 'button',
        label: 'রিভিউ লিখুন',
        link: reviewLink,
        lead: 'এখানে রিভিউ লিখুন:',
      },
    ],
  }),
};
