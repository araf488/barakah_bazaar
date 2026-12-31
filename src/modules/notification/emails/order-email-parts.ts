import {
  Language,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../../infra/prisma/prisma-client';
import type { OrderForEmail } from '../../order/order.repository';
import { EmailBlock, EmailFact, EmailWords } from './email-content';
import { countIn, dateIn, deliveryWindowIn, moneyIn, moneyOffIn } from './email-format';

/** A longer basket ends in "and N more": Gmail cuts an email off at about 100 KB. */
const MAX_LINES = 40;

export interface OrderEmailInput {
  readonly order: OrderForEmail;
  /** The order's own page in the shop, in the reader's language. */
  readonly orderLink: string;
  /** The page the order is paid on. Only an email about an order that can be paid online carries it. */
  readonly paymentLink: string;
  /** Whether this cash order can be paid online instead, as things stand now. */
  readonly payableOnline: boolean;
  /**
   * The customer's reviews page, where the products of a delivered order wait for one. `null` for a
   * guest, who has no account to review from.
   */
  readonly reviewLink: string | null;
}

/** The words every order email shares. */
interface OrderCopy {
  readonly orderNumber: string;
  readonly placedOn: string;
  readonly cancelledOn: string;
  readonly deliveryTime: string;
  readonly anyTime: string;
  readonly deliveredOn: string;
  readonly deliverTo: string;
  readonly deliveredTo: string;
  readonly payment: string;
  readonly cash: string;
  readonly paidOnline: string;
  readonly notPaid: string;
  readonly neverPaid: string;
  readonly refunded: string;
  readonly receiptTitle: string;
  readonly more: (count: string) => string;
  readonly subtotal: string;
  readonly delivery: string;
  readonly free: string;
  readonly discount: string;
  readonly promoCode: (code: string) => string;
  readonly total: string;
  readonly seeOrder: string;
  readonly seeOrderLead: string;
  readonly payInstead: string;
  readonly payOnline: string;
  readonly payOnlineLead: string;
}

const COPY: Readonly<Record<Language, OrderCopy>> = {
  [Language.EN]: {
    orderNumber: 'Order number',
    placedOn: 'Placed on',
    cancelledOn: 'Cancelled on',
    deliveryTime: 'Delivery time',
    anyTime: 'No preferred time',
    deliveredOn: 'Delivered on',
    deliverTo: 'Delivering to',
    deliveredTo: 'Delivered to',
    payment: 'Payment',
    cash: 'Cash on delivery',
    paidOnline: 'Paid online',
    notPaid: 'Online payment, not paid yet',
    neverPaid: 'Online payment, not paid',
    refunded: 'Paid online, refunded',
    receiptTitle: 'What you ordered',
    more: (count) => `and ${count} more on your order page`,
    subtotal: 'Items',
    delivery: 'Delivery',
    free: 'Free',
    discount: 'Discount',
    promoCode: (code) => `Promo code ${code}`,
    total: 'Total',
    seeOrder: 'See your order',
    seeOrderLead: 'See your order here:',
    payInstead:
      'No cash at hand? You can pay online any time before the rider sets out. Then there is nothing to pay at the door.',
    payOnline: 'Pay online',
    payOnlineLead: 'Pay online here:',
  },
  [Language.BN]: {
    orderNumber: 'অর্ডার নম্বর',
    placedOn: 'অর্ডারের তারিখ',
    cancelledOn: 'বাতিলের তারিখ',
    deliveryTime: 'ডেলিভারির সময়',
    anyTime: 'নির্দিষ্ট সময় নেই',
    deliveredOn: 'পৌঁছেছে',
    deliverTo: 'যেখানে পৌঁছাবে',
    deliveredTo: 'যেখানে পৌঁছেছে',
    payment: 'পেমেন্ট',
    cash: 'ক্যাশ অন ডেলিভারি',
    paidOnline: 'অনলাইনে পরিশোধ হয়েছে',
    notPaid: 'অনলাইন পেমেন্ট, এখনো পরিশোধ হয়নি',
    neverPaid: 'অনলাইন পেমেন্ট, পরিশোধ হয়নি',
    refunded: 'অনলাইনে পরিশোধ, টাকা ফেরত গেছে',
    receiptTitle: 'আপনার অর্ডার',
    more: (count) => `আরও ${count}টি পণ্য অর্ডারের পাতায় দেখুন`,
    subtotal: 'পণ্যের দাম',
    delivery: 'ডেলিভারি চার্জ',
    free: 'ফ্রি',
    discount: 'ছাড়',
    promoCode: (code) => `প্রোমো কোড ${code}`,
    total: 'মোট',
    seeOrder: 'অর্ডারটি দেখুন',
    seeOrderLead: 'অর্ডারটি এখানে দেখুন:',
    payInstead:
      'হাতে নগদ টাকা নেই? রাইডার বের হওয়ার আগে যেকোনো সময় অনলাইনে পরিশোধ করতে পারেন। তখন দরজায় আর কিছু দিতে হবে না।',
    payOnline: 'অনলাইনে পরিশোধ করুন',
    payOnlineLead: 'এখানে অনলাইনে পরিশোধ করুন:',
  },
};

export const isPaid = (order: OrderForEmail): boolean => order.paymentStatus === PaymentStatus.PAID;

/** Placed without an account, so its email goes to an address nobody confirmed. */
export const isGuest = (order: OrderForEmail): boolean => order.userId === null;

export const isCash = (order: OrderForEmail): boolean =>
  order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY;

/** Placed to be paid online, and the money has not come. */
export const awaitsPayment = (order: OrderForEmail): boolean =>
  order.status === OrderStatus.PLACED && !isCash(order) && !isPaid(order);

const paymentWords = (order: OrderForEmail, copy: OrderCopy): string => {
  if (isCash(order)) {
    return copy.cash;
  }
  if (order.paymentStatus === PaymentStatus.REFUNDED) {
    return copy.refunded;
  }
  if (isPaid(order)) {
    return copy.paidOnline;
  }
  return order.cancelledAt === null ? copy.notPaid : copy.neverPaid;
};

/** The address on one line, in the storefront's order: road, area, upazila, district, post code. */
const placeLine = (order: OrderForEmail): string => {
  const place = [order.addressLine, order.area, order.upazila, order.district]
    .filter(Boolean)
    .join(', ');
  return order.postCode ? `${place} ${order.postCode}` : place;
};

const deliveryTime = (order: OrderForEmail, language: Language): string =>
  order.deliverySlot && order.deliveryDate
    ? deliveryWindowIn(language, order.deliveryDate, order.deliverySlot)
    : COPY[language].anyTime;

/** The window the customer chose, or, once the order has arrived, the day it did. */
const deliveryFact = (order: OrderForEmail, language: Language): EmailFact => {
  const copy = COPY[language];
  return order.deliveredAt === null
    ? { label: copy.deliveryTime, value: deliveryTime(order, language) }
    : { label: copy.deliveredOn, value: dateIn(language, order.deliveredAt) };
};

/**
 * Where and when it goes; for a cancelled order only the day it ended, since it goes nowhere. A guest
 * reads only when: a mistyped email address must not tell a stranger where somebody lives.
 */
const journeyFacts = (order: OrderForEmail, language: Language): EmailFact[] => {
  const copy = COPY[language];
  if (order.cancelledAt !== null) {
    return [{ label: copy.cancelledOn, value: dateIn(language, order.cancelledAt) }];
  }
  if (isGuest(order)) {
    return [deliveryFact(order, language)];
  }
  return [
    deliveryFact(order, language),
    {
      label: order.deliveredAt === null ? copy.deliverTo : copy.deliveredTo,
      value: `${order.recipientName}, ${placeLine(order)}`,
    },
  ];
};

const factsOf = (
  order: OrderForEmail,
  language: Language,
  extra: readonly EmailFact[],
): EmailBlock => {
  const copy = COPY[language];
  return {
    kind: 'facts',
    facts: [
      { label: copy.orderNumber, value: order.orderNumber },
      { label: copy.placedOn, value: dateIn(language, order.placedAt) },
      ...journeyFacts(order, language),
      { label: copy.payment, value: paymentWords(order, copy) },
      ...extra,
    ],
  };
};

/** Names the promo code beside what it took off. An order holds one code at most. */
const discountLabel = (order: OrderForEmail, copy: OrderCopy): string => {
  const code = order.redemptions[0]?.promotion.code;
  return code ? copy.promoCode(code) : copy.discount;
};

const totalsOf = (order: OrderForEmail, language: Language): EmailFact[] => {
  const copy = COPY[language];
  const free = order.deliveryFeePoysha === 0n;
  return [
    { label: copy.subtotal, value: moneyIn(language, order.subtotalPoysha) },
    { label: copy.delivery, value: free ? copy.free : moneyIn(language, order.deliveryFeePoysha) },
    ...(order.discountPoysha > 0n
      ? [{ label: discountLabel(order, copy), value: moneyOffIn(language, order.discountPoysha) }]
      : []),
  ];
};

/** What was ordered and what it costs, at the prices frozen on the order. */
const receiptOf = (order: OrderForEmail, language: Language): EmailBlock => {
  const copy = COPY[language];
  const left = order.items.length - MAX_LINES;
  return {
    kind: 'receipt',
    title: copy.receiptTitle,
    lines: order.items.slice(0, MAX_LINES).map((item) => ({
      name: language === Language.BN ? item.productNameBn : item.productNameEn,
      detail: `${countIn(language, item.quantity)} × ${item.variantNameEn}`,
      amount: moneyIn(language, item.lineTotalPoysha),
    })),
    more: left > 0 ? copy.more(countIn(language, left)) : null,
    totals: totalsOf(order, language),
    total: { label: copy.total, value: moneyIn(language, order.totalPoysha) },
  };
};

export const seeOrder = (language: Language, orderLink: string): EmailBlock => ({
  kind: 'button',
  label: COPY[language].seeOrder,
  link: orderLink,
  lead: COPY[language].seeOrderLead,
});

/** Offers a cash order's reader to pay online instead; nothing when that is not possible. */
export const payOnlineInstead = (
  language: Language,
  { payableOnline, paymentLink }: OrderEmailInput,
): readonly EmailBlock[] => {
  const copy = COPY[language];
  return payableOnline
    ? [
        { kind: 'text', text: copy.payInstead },
        {
          kind: 'button',
          label: copy.payOnline,
          link: paymentLink,
          lead: copy.payOnlineLead,
        },
      ]
    : [];
};

/** How one email begins. The order itself follows, the same under each of them. */
export type Opening = Pick<EmailWords, 'subject' | 'preheader' | 'heading'> & {
  readonly blocks: readonly EmailBlock[];
  /** What only this email has to add to the facts about the order. */
  readonly facts?: readonly EmailFact[];
};

export const withOrder = (
  { order }: OrderEmailInput,
  language: Language,
  { blocks, facts = [], ...opening }: Opening,
): EmailWords => ({
  ...opening,
  blocks: [...blocks, factsOf(order, language, facts), receiptOf(order, language)],
});

export type OpeningsByLanguage = Readonly<Record<Language, (input: OrderEmailInput) => Opening>>;
