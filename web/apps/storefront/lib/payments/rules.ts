import type { Order, OrderStatus, PaymentMethod, PaymentStatus } from '../checkout/api';

export const CASH_ON_DELIVERY: PaymentMethod = 'CASH_ON_DELIVERY';

/** The methods paid on a provider's own page. The shop has at most one of them on at a time. */
const ONLINE_METHODS: readonly PaymentMethod[] = ['SSLCOMMERZ', 'BKASH'];

/** Whether an order by this method is paid online, before it is delivered. */
export const isOnlineMethod = (method: PaymentMethod): boolean => ONLINE_METHODS.includes(method);

/** Whether these pages can show and start this method; the API may name one they cannot yet. */
export const isKnownMethod = (method: PaymentMethod): boolean =>
  method === CASH_ON_DELIVERY || isOnlineMethod(method);

/** The method chosen before the shopper touches anything: cash wherever it is offered. */
export const usualMethod = (offered: readonly PaymentMethod[]): PaymentMethod =>
  offered.includes(CASH_ON_DELIVERY) ? CASH_ON_DELIVERY : (offered[0] ?? CASH_ON_DELIVERY);

/** The payment form's `intent` that moves the order to cash on delivery instead of paying. */
export const SWITCH_TO_COD_INTENT = 'cod';

/** The method a checkout form asked for; anything unknown is cash on delivery. */
export const parsePaymentMethod = (value: unknown): PaymentMethod =>
  ONLINE_METHODS.find((method) => method === value) ?? CASH_ON_DELIVERY;

type PayableOrder = Pick<Order, 'paymentMethod' | 'paymentStatus' | 'status'>;

/**
 * Whether the shopper can still pay this order online, or move it to cash: an online order the
 * shop has not confirmed and nobody has paid. The API makes the final call (the payment window may
 * have closed), and says why when it refuses.
 */
export const awaitsOnlinePayment = (order: PayableOrder): boolean =>
  isOnlineMethod(order.paymentMethod) &&
  order.status === 'PLACED' &&
  order.paymentStatus !== 'PAID';

/** The cash orders the API still takes an online payment for (`CASH_PAYABLE_ONLINE`): not out for delivery. */
const CASH_PAYABLE_ONLINE: readonly OrderStatus[] = ['PLACED', 'CONFIRMED', 'PICKING'];

/** An order that will never be paid any more. */
const CLOSED: readonly OrderStatus[] = ['CANCELLED', 'REFUNDED'];

/** Whether the shopper still owes this order's total in cash, to the rider. */
export const owesCash = (order: PayableOrder): boolean =>
  order.paymentMethod === CASH_ON_DELIVERY &&
  order.paymentStatus !== 'PAID' &&
  !CLOSED.includes(order.status);

/** Whether a cash order may be paid online instead: nobody has paid it and the rider has not set out. */
export const cashPayableOnline = (order: PayableOrder): boolean =>
  owesCash(order) && CASH_PAYABLE_ONLINE.includes(order.status);

/** Cancelled after it was paid online: the API keeps it `PAID` until the refund has really finished. */
const cancelledAfterPaying = (order: PayableOrder): boolean =>
  isOnlineMethod(order.paymentMethod) &&
  order.status === 'CANCELLED' &&
  order.paymentStatus === 'PAID';

type RefundableOrder = PayableOrder & Pick<Order, 'totalPoysha' | 'refundOnItsWayPoysha'>;

/** Money on its way back to the shopper. */
export interface RefundOnItsWay {
  /** `null` when the API could not say how much. */
  poysha: number | null;
  /** Whether it goes back because the order was cancelled. */
  cancelled: boolean;
}

/**
 * The money the shopper is waiting to get back, or `null`. The API counts it; when it could not, a
 * cancelled order still marked paid tells the same, without the amount.
 */
export const refundOnItsWay = (order: RefundableOrder): RefundOnItsWay | null => {
  const cancelled = order.status === 'CANCELLED';
  if (order.refundOnItsWayPoysha === undefined) {
    return cancelledAfterPaying(order) ? { poysha: null, cancelled } : null;
  }
  return order.refundOnItsWayPoysha > 0 ? { poysha: order.refundOnItsWayPoysha, cancelled } : null;
};

/**
 * The payment word for the order page. "Refund on its way" replaces the API's own only when the whole
 * payment goes back: with part of it the order is still paid, and one that moved to cash on delivery
 * has yet to be.
 */
export const paymentWord = (order: RefundableOrder): PaymentStatus | 'REFUND_ON_ITS_WAY' => {
  const refund = refundOnItsWay(order);
  const wholePayment =
    refund !== null &&
    (refund.cancelled ||
      (order.paymentStatus === 'PAID' && (refund.poysha ?? 0) >= order.totalPoysha));
  return wholePayment && isOnlineMethod(order.paymentMethod)
    ? 'REFUND_ON_ITS_WAY'
    : order.paymentStatus;
};

/**
 * Where a payment may send the browser: the provider's page, over http(s) only, so a broken or
 * hostile answer can never become a `javascript:` or `data:` navigation.
 */
export const isNavigableUrl = (value: string): boolean => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
};
