import { type CallerContext, callApiExplained } from '../auth/api';
import type { Order, PaymentMethod } from '../checkout/api';

// Server-side client for paying an order (src/modules/payment/hosted-checkout.controller.ts) and
// moving it to cash on delivery (PATCH /orders/:id/payment-method in src/modules/order).

/** The smallest and largest order, both included, the online method takes. */
export interface OnlineAmountRange {
  minPoysha: number;
  maxPoysha: number;
}

/** `PaymentMethodsDto`: cash on delivery always, an online method only when its provider is on. */
export interface PaymentMethods {
  methods: PaymentMethod[];
  /** Absent when the online method has no limits, or there is none. */
  onlineAmountRange?: OnlineAmountRange;
  /** True while the online method runs on the provider's test site, where no real money moves. */
  testMode?: boolean;
}

/** `CheckoutStartedDto`: the provider's payment page and how long the attempt stays open. */
export interface CheckoutStarted {
  redirectUrl: string;
  expiresInSeconds: number;
}

/** Public: the footer and the home page read it without a session. */
export const PAYMENT_METHODS_PATH = '/payments/methods';
const ORDERS_PATH = '/orders';
const COD: PaymentMethod = 'CASH_ON_DELIVERY';

export const paymentsApi = {
  methods: (caller: CallerContext) =>
    callApiExplained<PaymentMethods>('GET', PAYMENT_METHODS_PATH, caller),
  start: (caller: CallerContext, orderId: string) =>
    callApiExplained<CheckoutStarted>(
      'POST',
      `${ORDERS_PATH}/${encodeURIComponent(orderId)}/payments`,
      caller,
    ),
  switchToCod: (caller: CallerContext, orderId: string) =>
    callApiExplained<Order>(
      'PATCH',
      `${ORDERS_PATH}/${encodeURIComponent(orderId)}/payment-method`,
      caller,
      { paymentMethod: COD },
    ),
};
