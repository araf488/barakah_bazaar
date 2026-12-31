import { Language, OrderStatus, PaymentStatus } from '../../../infra/prisma/prisma-client';
import { OrderMessages } from '../../order/order.constants';
import type { OrderForEmail } from '../../order/order.repository';
import { EmailBlock } from './email-content';
import { OpeningsByLanguage, isCash, isGuest, isPaid, seeOrder } from './order-email-parts';

/** Who or what ended an order. */
type CancelReason = 'customer' | 'shop' | 'notPaid' | 'notConfirmed';

/** Where the money of a cancelled order is. */
type CancelledMoney = 'cash' | 'online' | 'goingBack' | 'returned' | 'withStaff';

/**
 * Read from the order's history. Only staff leave their id on a cancellation, and the sweep leaves its
 * own fixed note. Whatever staff or the customer typed stays in the shop: it was not written for this
 * email.
 */
const reasonOf = (order: OrderForEmail): CancelReason => {
  const cancellation = order.events.find((event) => event.toStatus === OrderStatus.CANCELLED);
  if (cancellation?.note === OrderMessages.AbandonedBySweep) {
    return isCash(order) ? 'notConfirmed' : 'notPaid';
  }
  return cancellation && cancellation.actorId === null ? 'customer' : 'shop';
};

const moneyOf = (order: OrderForEmail): CancelledMoney => {
  if (isCash(order)) {
    return isPaid(order) ? 'withStaff' : 'cash';
  }
  if (order.paymentStatus === PaymentStatus.REFUNDED) {
    return 'returned';
  }
  return isPaid(order) ? 'goingBack' : 'online';
};

const REASONS: Readonly<Record<Language, Readonly<Record<CancelReason, string>>>> = {
  [Language.EN]: {
    customer: 'We have cancelled your order, as you asked.',
    shop: 'Our team has cancelled your order. We are sorry for the trouble.',
    notPaid:
      'We did not receive your payment in time, so your order was cancelled. You can place a new order any time.',
    notConfirmed:
      'We could not confirm your order in time, so it was cancelled. We are sorry. You can place a new order any time.',
  },
  [Language.BN]: {
    customer: 'আপনার কথামতো অর্ডারটি বাতিল করেছি।',
    shop: 'আমাদের টিম আপনার অর্ডারটি বাতিল করেছে। অসুবিধার জন্য দুঃখিত।',
    notPaid: 'সময়মতো পেমেন্ট পাইনি, তাই অর্ডারটি বাতিল হয়েছে। চাইলে যেকোনো সময় নতুন অর্ডার করতে পারেন।',
    notConfirmed:
      'অর্ডারটি সময়মতো নিশ্চিত করতে পারিনি, তাই এটি বাতিল হয়েছে। আমরা দুঃখিত। চাইলে যেকোনো সময় নতুন অর্ডার করতে পারেন।',
  },
};

/** `null` where only staff know how the money goes back: cash they had already taken. */
const MONEY: Readonly<Record<Language, Readonly<Record<CancelledMoney, string | null>>>> = {
  [Language.EN]: {
    cash: 'There is nothing to pay.',
    online: 'There is nothing to pay. If any money was taken, we will find it and send it back.',
    goingBack:
      'We are sending your money back to the card or account you paid from. It can take several days.',
    returned: 'Your money has gone back to the card or account you paid from.',
    withStaff: null,
  },
  [Language.BN]: {
    cash: 'আপনাকে কোনো টাকা দিতে হবে না।',
    online: 'আপনাকে কোনো টাকা দিতে হবে না। টাকা কাটা হয়ে থাকলে আমরা তা খুঁজে বের করে ফেরত পাঠাব।',
    goingBack:
      'যে কার্ড বা অ্যাকাউন্ট থেকে দিয়েছিলেন, সেখানেই আপনার টাকা ফেরত পাঠাচ্ছি। এতে কয়েক দিন লাগতে পারে।',
    returned: 'যে কার্ড বা অ্যাকাউন্ট থেকে দিয়েছিলেন, সেখানেই আপনার টাকা ফেরত গেছে।',
    withStaff: null,
  },
};

const cancelledTexts = (order: OrderForEmail, language: Language): EmailBlock[] =>
  [REASONS[language][reasonOf(order)], MONEY[language][moneyOf(order)]]
    .filter((text) => text !== null)
    .map((text) => ({ kind: 'text', text }));

export const CANCELLED: OpeningsByLanguage = {
  [Language.EN]: ({ order, orderLink }) => ({
    subject: `Order ${order.orderNumber} was cancelled`,
    preheader: REASONS[Language.EN][reasonOf(order)],
    heading: ['Your order', 'was cancelled.'],
    blocks: [...cancelledTexts(order, Language.EN), seeOrder(Language.EN, orderLink)],
  }),
  [Language.BN]: ({ order, orderLink }) => ({
    subject: `অর্ডার ${order.orderNumber} বাতিল হয়েছে`,
    preheader: REASONS[Language.BN][reasonOf(order)],
    heading: ['আপনার অর্ডার', 'বাতিল হয়েছে।'],
    blocks: [...cancelledTexts(order, Language.BN), seeOrder(Language.BN, orderLink)],
  }),
};

/** Only an account can move its own unpaid order to cash. */
const FAILED_NOTE: Readonly<Record<Language, { guest: string; account: string }>> = {
  [Language.EN]: {
    guest:
      'If any money was taken, we will find it and either count it towards this order or send it back.',
    account:
      'If any money was taken, we will find it and either count it towards this order or send it back. If you would rather not pay online, choose cash on delivery on the same page.',
  },
  [Language.BN]: {
    guest: 'টাকা কাটা হয়ে থাকলে আমরা তা খুঁজে বের করে এই অর্ডারে ধরব, নয়তো ফেরত পাঠাব।',
    account:
      'টাকা কাটা হয়ে থাকলে আমরা তা খুঁজে বের করে এই অর্ডারে ধরব, নয়তো ফেরত পাঠাব। অনলাইনে পরিশোধ করতে না চাইলে একই পাতায় ক্যাশ অন ডেলিভারি বেছে নিন।',
  },
};

const failedNote = (order: OrderForEmail, language: Language): string =>
  FAILED_NOTE[language][isGuest(order) ? 'guest' : 'account'];

/** One try at paying failed. The order still waits, for as long as its items are held. */
export const PAYMENT_FAILED: OpeningsByLanguage = {
  [Language.EN]: ({ order, paymentLink }) => ({
    subject: `The payment for order ${order.orderNumber} did not go through`,
    preheader: 'Your order is still waiting. You can try again.',
    heading: ['The payment', 'did not go through.'],
    blocks: [
      {
        kind: 'text',
        text: 'Your order is still waiting for your payment. We hold your items for a short time only, so please try again soon.',
      },
      {
        kind: 'button',
        label: 'Try the payment again',
        link: paymentLink,
        lead: 'Try the payment again here:',
      },
      {
        kind: 'note',
        text: failedNote(order, Language.EN),
      },
    ],
  }),
  [Language.BN]: ({ order, paymentLink }) => ({
    subject: `অর্ডার ${order.orderNumber} এর পেমেন্ট সফল হয়নি`,
    preheader: 'অর্ডারটি এখনো অপেক্ষায় আছে। আবার চেষ্টা করতে পারেন।',
    heading: ['পেমেন্ট', 'সফল হয়নি।'],
    blocks: [
      {
        kind: 'text',
        text: 'অর্ডারটি এখনো আপনার পেমেন্টের অপেক্ষায় আছে। পণ্যগুলো অল্প সময়ের জন্যই রাখা থাকে, তাই দয়া করে তাড়াতাড়ি আবার চেষ্টা করুন।',
      },
      {
        kind: 'button',
        label: 'আবার পেমেন্ট করুন',
        link: paymentLink,
        lead: 'এখানে আবার পেমেন্ট করুন:',
      },
      {
        kind: 'note',
        text: failedNote(order, Language.BN),
      },
    ],
  }),
};
