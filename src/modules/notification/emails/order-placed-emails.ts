import { Language } from '../../../infra/prisma/prisma-client';
import type { OrderForEmail } from '../../order/order.repository';
import { moneyIn } from './email-format';
import {
  OpeningsByLanguage,
  isCash,
  isGuest,
  payOnlineInstead,
  seeOrder,
} from './order-email-parts';

/** A guest's cash order waits for a phone call, and an unanswered call is why one would stall. */
const RECEIVED_ORDER: Readonly<Record<Language, { guest: string; account: string }>> = {
  [Language.EN]: {
    guest:
      'Thank you for shopping at Barakah Bazaar. We will call you on the phone number you gave us, and start packing once you have confirmed the order.',
    account:
      'Thank you for shopping at Barakah Bazaar. We will check your order and email you when it is confirmed.',
  },
  [Language.BN]: {
    guest:
      'বারাকাহ বাজারে অর্ডার করার জন্য ধন্যবাদ। আপনার দেওয়া ফোন নম্বরে আমরা কল করব। কলে অর্ডারটি নিশ্চিত করলেই প্যাকিং শুরু হবে।',
    account:
      'বারাকাহ বাজারে অর্ডার করার জন্য ধন্যবাদ। আমরা অর্ডারটি দেখে নিচ্ছি, নিশ্চিত হলে ইমেইলে জানাব।',
  },
};

const receivedOrderText = (order: OrderForEmail, language: Language): string =>
  RECEIVED_ORDER[language][isGuest(order) ? 'guest' : 'account'];

export const RECEIVED: OpeningsByLanguage = {
  [Language.EN]: (input) => ({
    subject: `We have your order ${input.order.orderNumber}`,
    preheader: `Total ${moneyIn(Language.EN, input.order.totalPoysha)}. We will tell you when it is confirmed.`,
    heading: ['We have', 'your order.'],
    blocks: [
      {
        kind: 'text',
        text: receivedOrderText(input.order, Language.EN),
      },
      seeOrder(Language.EN, input.orderLink),
      ...payOnlineInstead(Language.EN, input),
    ],
  }),
  [Language.BN]: (input) => ({
    subject: `আপনার অর্ডার ${input.order.orderNumber} পেয়েছি`,
    preheader: `মোট ${moneyIn(Language.BN, input.order.totalPoysha)}। নিশ্চিত হলে আপনাকে জানাব।`,
    heading: ['আপনার অর্ডার', 'পেয়েছি।'],
    blocks: [
      {
        kind: 'text',
        text: receivedOrderText(input.order, Language.BN),
      },
      seeOrder(Language.BN, input.orderLink),
      ...payOnlineInstead(Language.BN, input),
    ],
  }),
};

/** Only an account can move its own unpaid order to cash. */
const JUST_PAID: Readonly<Record<Language, { guest: string; account: string }>> = {
  [Language.EN]: {
    guest: 'If you have just paid, there is nothing more to do: another email will confirm it.',
    account:
      'If you have just paid, there is nothing more to do: another email will confirm it. If you would rather not pay online, choose cash on delivery on the same page.',
  },
  [Language.BN]: {
    guest: 'এইমাত্র পরিশোধ করে থাকলে আর কিছু করার নেই, আরেকটি ইমেইলে তা নিশ্চিত করা হবে।',
    account:
      'এইমাত্র পরিশোধ করে থাকলে আর কিছু করার নেই, আরেকটি ইমেইলে তা নিশ্চিত করা হবে। অনলাইনে পরিশোধ করতে না চাইলে একই পাতায় ক্যাশ অন ডেলিভারি বেছে নিন।',
  },
};

const justPaid = (order: OrderForEmail, language: Language): string =>
  JUST_PAID[language][isGuest(order) ? 'guest' : 'account'];

/** Sent the moment the order is placed, so the reader may be paying at that very time. */
export const AWAITING_PAYMENT: OpeningsByLanguage = {
  [Language.EN]: ({ order, paymentLink }) => ({
    subject: `Order ${order.orderNumber} is waiting for your payment`,
    preheader: `${moneyIn(Language.EN, order.totalPoysha)} to pay. We hold your items for a short time only.`,
    heading: ['Waiting for', 'your payment.'],
    blocks: [
      {
        kind: 'text',
        text: 'We have your order. We hold your items for a short time only, so please pay soon.',
      },
      {
        kind: 'button',
        label: 'Pay for this order',
        link: paymentLink,
        lead: 'Pay for this order here:',
      },
      {
        kind: 'note',
        text: justPaid(order, Language.EN),
      },
    ],
  }),
  [Language.BN]: ({ order, paymentLink }) => ({
    subject: `অর্ডার ${order.orderNumber} আপনার পেমেন্টের অপেক্ষায়`,
    preheader: `${moneyIn(Language.BN, order.totalPoysha)} পরিশোধ বাকি। পণ্যগুলো অল্প সময়ের জন্যই রাখা থাকে।`,
    heading: ['আপনার পেমেন্টের', 'অপেক্ষায়।'],
    blocks: [
      {
        kind: 'text',
        text: 'আপনার অর্ডার পেয়েছি। পণ্যগুলো অল্প সময়ের জন্যই রাখা থাকে, তাই দয়া করে তাড়াতাড়ি পরিশোধ করুন।',
      },
      {
        kind: 'button',
        label: 'এই অর্ডারের টাকা দিন',
        link: paymentLink,
        lead: 'এখান থেকে টাকা পরিশোধ করুন:',
      },
      {
        kind: 'note',
        text: justPaid(order, Language.BN),
      },
    ],
  }),
};

/** Who is waiting for what once an order is confirmed: nothing, cash at the door, or our own check. */
const confirmedText = (order: OrderForEmail, language: Language): string => {
  const words = CONFIRMED_TEXT[language];
  if (order.paymentHeldAt !== null) {
    return words.checking;
  }
  return isCash(order) ? words.cash(moneyIn(language, order.totalPoysha)) : words.paid;
};

const CONFIRMED_TEXT: Readonly<
  Record<Language, { checking: string; paid: string; cash: (total: string) => string }>
> = {
  [Language.EN]: {
    checking:
      'We have your payment. A member of our team looks at it before we start packing. You do not need to do anything.',
    paid: 'We have your payment and are getting your order ready.',
    cash: (total) =>
      `We are getting your order ready. Please keep ${total} in cash for when it arrives.`,
  },
  [Language.BN]: {
    checking:
      'আপনার পেমেন্ট পেয়েছি। প্যাকিং শুরুর আগে আমাদের টিমের একজন এটি দেখে নেবেন। আপনাকে কিছু করতে হবে না।',
    paid: 'আপনার পেমেন্ট পেয়েছি, অর্ডারটি প্রস্তুত করা হচ্ছে।',
    cash: (total) => `আপনার অর্ডার প্রস্তুত করা হচ্ছে। হাতে পাওয়ার সময় নগদ ${total} সাথে রাখুন।`,
  },
};

export const CONFIRMED: OpeningsByLanguage = {
  [Language.EN]: (input) => ({
    subject: `Order ${input.order.orderNumber} is confirmed`,
    preheader: `Total ${moneyIn(Language.EN, input.order.totalPoysha)}.`,
    heading: ['Your order', 'is confirmed.'],
    blocks: [
      { kind: 'text', text: confirmedText(input.order, Language.EN) },
      seeOrder(Language.EN, input.orderLink),
      ...payOnlineInstead(Language.EN, input),
    ],
  }),
  [Language.BN]: (input) => ({
    subject: `অর্ডার ${input.order.orderNumber} নিশ্চিত হয়েছে`,
    preheader: `মোট ${moneyIn(Language.BN, input.order.totalPoysha)}।`,
    heading: ['আপনার অর্ডার', 'নিশ্চিত হয়েছে।'],
    blocks: [
      { kind: 'text', text: confirmedText(input.order, Language.BN) },
      seeOrder(Language.BN, input.orderLink),
      ...payOnlineInstead(Language.BN, input),
    ],
  }),
};

const RECEIVED_TEXT: Readonly<
  Record<Language, { paid: (total: string) => string; checking: string }>
> = {
  [Language.EN]: {
    paid: (total) =>
      `Thank you. You paid ${total} online, so there is nothing to pay when your order arrives.`,
    checking:
      'Thank you, we have your payment. A member of our team looks at it before your order leaves. You do not need to do anything, and there is nothing to pay at the door.',
  },
  [Language.BN]: {
    paid: (total) =>
      `ধন্যবাদ। আপনি অনলাইনে ${total} পরিশোধ করেছেন, তাই অর্ডার হাতে পাওয়ার সময় রাইডারকে আর কিছু দিতে হবে না।`,
    checking:
      'ধন্যবাদ, আপনার পেমেন্ট পেয়েছি। অর্ডার পাঠানোর আগে আমাদের টিমের একজন এটি দেখে নেবেন। আপনাকে কিছু করতে হবে না, দরজায়ও কিছু দিতে হবে না।',
  },
};

const receivedText = (order: OrderForEmail, language: Language): string => {
  const words = RECEIVED_TEXT[language];
  return order.paymentHeldAt === null
    ? words.paid(moneyIn(language, order.totalPoysha))
    : words.checking;
};

/** A cash order paid online after it was confirmed. The reader was told to keep cash; now they need none. */
export const PAYMENT_RECEIVED: OpeningsByLanguage = {
  [Language.EN]: ({ order, orderLink }) => ({
    subject: `We have your payment for order ${order.orderNumber}`,
    preheader: `${moneyIn(Language.EN, order.totalPoysha)} paid online. There is nothing to pay at the door.`,
    heading: ['We have', 'your payment.'],
    blocks: [
      { kind: 'text', text: receivedText(order, Language.EN) },
      seeOrder(Language.EN, orderLink),
    ],
  }),
  [Language.BN]: ({ order, orderLink }) => ({
    subject: `অর্ডার ${order.orderNumber} এর পেমেন্ট পেয়েছি`,
    preheader: `অনলাইনে ${moneyIn(Language.BN, order.totalPoysha)} পরিশোধ হয়েছে। দরজায় কিছু দিতে হবে না।`,
    heading: ['আপনার পেমেন্ট', 'পেয়েছি।'],
    blocks: [
      { kind: 'text', text: receivedText(order, Language.BN) },
      seeOrder(Language.BN, orderLink),
    ],
  }),
};
