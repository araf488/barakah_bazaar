import {
  Language,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../../infra/prisma/prisma-client';
import type { OrderForEmail } from '../../order/order.repository';
import { EmailBlock, EmailFact } from './email-content';
import { dateIn, moneyIn } from './email-format';
import { OpeningsByLanguage, awaitsPayment, seeOrder } from './order-email-parts';

/** What a refund leaves of its order, when the reader could take it for a cancellation. */
type OrderAfterRefund = 'waitsForPayment' | 'goesOn';

/** Statuses in which the parcel is still to come. */
const UNDER_WAY: readonly OrderStatus[] = [
  OrderStatus.PLACED,
  OrderStatus.CONFIRMED,
  OrderStatus.PICKING,
  OrderStatus.DISPATCHED,
];

/** `null` when the order is over or its whole payment went back: there is nothing to reassure about. */
const afterRefund = (order: OrderForEmail): OrderAfterRefund | null => {
  if (!UNDER_WAY.includes(order.status) || order.paymentStatus === PaymentStatus.REFUNDED) {
    return null;
  }
  return awaitsPayment(order) ? 'waitsForPayment' : 'goesOn';
};

interface RefundCopy {
  /** Cash is handed back; anything else returns to the card or account it came from. */
  readonly byHand: (amount: string) => string;
  readonly online: (amount: string) => string;
  readonly after: Readonly<Record<OrderAfterRefund, string>>;
  readonly amount: string;
  readonly returnedOn: string;
}

const COPY: Readonly<Record<Language, RefundCopy>> = {
  [Language.EN]: {
    byHand: (amount) => `We have given back ${amount} of the cash you paid for this order.`,
    online: (amount) =>
      `We have sent ${amount} back to the card or account you paid from. It can take a few days to show there.`,
    after: {
      waitsForPayment: 'Your order was not cancelled. It is still waiting for your payment.',
      goesOn: 'Your order was not cancelled. It goes ahead as before.',
    },
    amount: 'Money returned',
    returnedOn: 'Returned on',
  },
  [Language.BN]: {
    byHand: (amount) => `এই অর্ডারের জন্য নগদ দেওয়া টাকা থেকে ${amount} ফেরত দিয়েছি।`,
    online: (amount) =>
      `যে কার্ড বা অ্যাকাউন্ট থেকে দিয়েছিলেন, সেখানে ${amount} ফেরত পাঠিয়েছি। সেখানে দেখা যেতে কয়েক দিন লাগতে পারে।`,
    after: {
      waitsForPayment: 'আপনার অর্ডার বাতিল হয়নি। এটি এখনো আপনার পেমেন্টের অপেক্ষায় আছে।',
      goesOn: 'আপনার অর্ডার বাতিল হয়নি। এটি আগের মতোই চলছে।',
    },
    amount: 'ফেরত দেওয়া টাকা',
    returnedOn: 'ফেরতের তারিখ',
  },
};

const amountOf = (order: OrderForEmail, language: Language): string =>
  moneyIn(
    language,
    order.payments.reduce((sum, refund) => sum + refund.amountPoysha, 0n),
  );

/**
 * The refund's own method, not the order's: an order moved to cash can still have an online payment
 * sent back.
 */
const isByHand = (order: OrderForEmail): boolean =>
  order.payments.some((refund) => refund.method === PaymentMethod.CASH_ON_DELIVERY);

const refundTexts = (order: OrderForEmail, language: Language): EmailBlock[] => {
  const copy = COPY[language];
  const amount = amountOf(order, language);
  const after = afterRefund(order);
  return [
    { kind: 'text', text: isByHand(order) ? copy.byHand(amount) : copy.online(amount) },
    ...(after === null ? [] : [{ kind: 'text' as const, text: copy.after[after] }]),
  ];
};

const refundFacts = (order: OrderForEmail, language: Language): EmailFact[] => {
  const copy = COPY[language];
  return [
    { label: copy.amount, value: amountOf(order, language) },
    ...order.payments.flatMap(({ capturedAt }) =>
      capturedAt === null ? [] : [{ label: copy.returnedOn, value: dateIn(language, capturedAt) }],
    ),
  ];
};

/** Money that really went back, all of it or a part. Never sent for a refund only asked for. */
export const MONEY_RETURNED: OpeningsByLanguage = {
  [Language.EN]: ({ order, orderLink }) => ({
    subject: `We have returned ${amountOf(order, Language.EN)} for order ${order.orderNumber}`,
    preheader: 'How much, and where it went.',
    // Not "your money": it may be only a part of it.
    heading: ['Your refund', 'has been made.'],
    blocks: [...refundTexts(order, Language.EN), seeOrder(Language.EN, orderLink)],
    facts: refundFacts(order, Language.EN),
  }),
  [Language.BN]: ({ order, orderLink }) => ({
    subject: `অর্ডার ${order.orderNumber} এর ${amountOf(order, Language.BN)} ফেরত দিয়েছি`,
    preheader: 'কত টাকা, আর কোথায় গেছে।',
    heading: ['আপনার টাকা', 'ফেরত দিয়েছি।'],
    blocks: [...refundTexts(order, Language.BN), seeOrder(Language.BN, orderLink)],
    facts: refundFacts(order, Language.BN),
  }),
};
