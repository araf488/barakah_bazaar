import { Env } from '../../config';
import { Order, OrderStatus, PaymentMethod, PaymentStatus } from '../../infra/prisma/prisma-client';
import { SslcommerzApi } from './gateways/sslcommerz.api';
import { PaymentConstants } from './payment.constants';

/**
 * Plain tables with no Nest and no order import, so the order module may read them although the
 * payment module already depends on orders.
 */

/**
 * The payment methods paid on a provider's own page. Everything but cash: they share one ledger
 * path, one stock hold, one settle, one refund and one reconciliation sweep.
 */
export type HostedPaymentMethod = Exclude<PaymentMethod, 'CASH_ON_DELIVERY'>;

/** The smallest and largest order, both included, a provider takes a payment for. */
export interface PaymentAmountRange {
  readonly minPoysha: bigint;
  readonly maxPoysha: bigint;
}

/** The little that differs between hosted methods outside the provider's own adapter. */
export interface HostedPaymentProfile {
  /** Route, under the API prefix, the provider sends the customer's browser back to. */
  readonly callbackRoute: string;
  /** Route, under the API prefix, the provider's server reports payments to. Null when it does not. */
  readonly notifyRoute: string | null;
  /**
   * Whether the customer can still pay on the provider's page after it reported a failed or cancelled
   * try, so that an attempt we already closed has to be asked about again.
   */
  readonly paysAfterClosing: boolean;
  /** Null when the provider's limits are not known. */
  readonly amountRange: PaymentAmountRange | null;
  /** Order event note when a payment by this method is captured. */
  readonly paidNote: string;
  /** Failure reason on an attempt the sweep gave up on. Stored; keep the wording. */
  readonly abandonedReason: string;
  /**
   * Failure reason on an attempt completed for a different amount or order. Stored **and matched
   * on** by the capture query, so changing the wording would misread every older row.
   */
  readonly mismatchReason: string;
}

/**
 * Every hosted method. A `Record`, so a new `PaymentMethod` value does not compile until it is
 * described here.
 */
export const HOSTED_PAYMENTS: Readonly<Record<HostedPaymentMethod, HostedPaymentProfile>> = {
  [PaymentMethod.BKASH]: {
    callbackRoute: PaymentConstants.BkashCallbackRoute,
    notifyRoute: null,
    paysAfterClosing: false,
    amountRange: null,
    paidNote: 'Paid by bKash.',
    abandonedReason: 'bKash never completed this payment.',
    mismatchReason: 'bKash completed a different amount or order.',
  },
  [PaymentMethod.SSLCOMMERZ]: {
    callbackRoute: PaymentConstants.SslcommerzCallbackRoute,
    notifyRoute: PaymentConstants.SslcommerzNotifyRoute,
    paysAfterClosing: true,
    amountRange: {
      minPoysha: SslcommerzApi.MinAmountPoysha,
      maxPoysha: SslcommerzApi.MaxAmountPoysha,
    },
    paidNote: 'Paid online through SSLCommerz.',
    abandonedReason: 'SSLCommerz never completed this payment.',
    mismatchReason: 'SSLCommerz completed a different amount or order.',
  },
};

/** Every method's mismatch reason: what marks a capture that never paid for its order. */
export const MISMATCH_REASONS: readonly string[] = Object.values(HOSTED_PAYMENTS).map(
  (profile) => profile.mismatchReason,
);

/** The hosted methods as a list, for queries over the ledger. */
export const HOSTED_PAYMENT_METHODS = Object.keys(HOSTED_PAYMENTS) as HostedPaymentMethod[];

/**
 * The method each `PAYMENT_PROVIDER` takes, or null when it takes none. A `Record` for the same
 * reason: a new provider does not compile until it says which method it serves.
 */
const METHOD_BY_PROVIDER: Readonly<Record<Env['PAYMENT_PROVIDER'], HostedPaymentMethod | null>> = {
  noop: null,
  bkash: PaymentMethod.BKASH,
  sslcommerz: PaymentMethod.SSLCOMMERZ,
};

/** Whether a method is paid on a provider's page, and so goes through the gateway. */
export const isHostedMethod = (method: PaymentMethod): method is HostedPaymentMethod =>
  HOSTED_PAYMENT_METHODS.some((hosted) => hosted === method);

/** Whether the provider behind a method takes an order of this size. */
export const isInAmountRange = (method: HostedPaymentMethod, totalPoysha: bigint): boolean => {
  const range = HOSTED_PAYMENTS[method].amountRange;
  return range === null || (totalPoysha >= range.minPoysha && totalPoysha <= range.maxPoysha);
};

/**
 * Where a cash order may still be paid online instead: until the rider sets out. After that the rider
 * asks for the cash, so money arriving online goes back.
 */
export const CASH_PAYABLE_ONLINE: readonly OrderStatus[] = [
  OrderStatus.PLACED,
  OrderStatus.CONFIRMED,
  OrderStatus.PICKING,
];

/**
 * The online method a cash order can be paid by right now instead, or null. For offering it; starting
 * a payment and capturing one each check again.
 */
export const onlineInsteadOfCash = (
  order: Pick<Order, 'status' | 'paymentMethod' | 'paymentStatus' | 'totalPoysha'>,
  provider: Env['PAYMENT_PROVIDER'],
): HostedPaymentMethod | null => {
  const online = hostedMethodFor(provider);
  const payable =
    order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY &&
    order.paymentStatus !== PaymentStatus.PAID &&
    CASH_PAYABLE_ONLINE.includes(order.status);

  return online !== null && payable && isInAmountRange(online, order.totalPoysha) ? online : null;
};

/** The method the configured provider takes; null under noop, which takes nothing online. */
export const hostedMethodFor = (provider: Env['PAYMENT_PROVIDER']): HostedPaymentMethod | null =>
  METHOD_BY_PROVIDER[provider];

/**
 * The profile of a method already known to be paid online, such as an attempt's. Throws on cash: a
 * row like that is a bug, and a missing mismatch reason would let money that never paid for an order
 * count as its payment.
 */
export const hostedProfileOf = (method: PaymentMethod): HostedPaymentProfile => {
  if (!isHostedMethod(method)) {
    throw new Error(`${method} is not paid on a provider's page`);
  }
  return HOSTED_PAYMENTS[method];
};
