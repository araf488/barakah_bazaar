import { cache } from 'react';

import { type CallerContext, callApi, callApiExplained } from '../../auth/api';
import type { PaymentMethod } from '../../checkout/api';
import type { Loaded } from '../orders/api';
import { staffCaller } from '../session';

// The staff payment routes (src/modules/payment/admin-payment.controller.ts).

export type TransactionDirection = 'CHARGE' | 'REFUND';
/** Where an online refund that is not finished stands. Only `NEEDS_CHECK` is for a person to settle. */
export type RefundProgress = 'ON_ITS_WAY' | 'NEEDS_CHECK';
export type TransactionStatus = 'PENDING' | 'CAPTURED' | 'FAILED' | 'CANCELLED';

/** One ledger row. Amounts are always positive; the direction says which way money went. */
export interface PaymentTransaction {
  id: string;
  orderId: string;
  method: PaymentMethod;
  direction: TransactionDirection;
  status: TransactionStatus;
  amountPoysha: number;
  gatewayReference: string | null;
  gatewayTransactionId: string | null;
  failureReason: string | null;
  /** Set only on an unfinished online refund. */
  refundProgress: RefundProgress | null;
  capturedAt: string | null;
  createdAt: string;
}

/** What one order has taken and given back, from the ledger. */
export interface OrderPaymentSummary {
  orderId: string;
  totalPoysha: number;
  capturedPoysha: number;
  refundedPoysha: number;
  outstandingPoysha: number;
  transactions: PaymentTransaction[];
}

export interface PaymentPage {
  items: PaymentTransaction[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LedgerQuery {
  page: number;
  status?: TransactionStatus;
  direction?: TransactionDirection;
  refundProgress?: RefundProgress;
}

export type ClaimOutcome = 'refunded' | 'not-refunded';

/** Ledger rows per page. */
export const LEDGER_PAGE_SIZE = 25;

const ADMIN_PAYMENTS_PATH = '/admin/payments';
const orderPath = (orderId: string) =>
  `${ADMIN_PAYMENTS_PATH}/orders/${encodeURIComponent(orderId)}`;

const unsigned = { ok: false, status: 401 } as const;

export const getOrderPayments = cache(
  async (orderId: string): Promise<Loaded<OrderPaymentSummary>> => {
    const caller = await staffCaller();
    return caller ? callApi<OrderPaymentSummary>('GET', orderPath(orderId), caller) : unsigned;
  },
);

export const listLedger = cache(async (query: LedgerQuery): Promise<Loaded<PaymentPage>> => {
  const caller = await staffCaller();
  if (!caller) {
    return unsigned;
  }
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(LEDGER_PAGE_SIZE),
  });
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.direction) {
    params.set('direction', query.direction);
  }
  if (query.refundProgress) {
    params.set('refundProgress', query.refundProgress);
  }
  return callApi<PaymentPage>('GET', `${ADMIN_PAYMENTS_PATH}?${params}`, caller);
});

/** Writes keep the refusal's message: the API names what is wrong with the amount or order. */
export const staffPaymentsApi = {
  collectCash: (
    caller: CallerContext,
    orderId: string,
    amountPoysha: number | null,
    note: string | null,
  ) =>
    callApiExplained<PaymentTransaction>('POST', `${orderPath(orderId)}/cash`, caller, {
      ...(amountPoysha === null ? {} : { amountPoysha }),
      ...(note ? { note } : {}),
    }),
  refund: (
    caller: CallerContext,
    orderId: string,
    amountPoysha: number | null,
    reason: string | null,
  ) =>
    callApiExplained<PaymentTransaction>('POST', `${orderPath(orderId)}/refund`, caller, {
      ...(amountPoysha === null ? {} : { amountPoysha }),
      ...(reason ? { reason } : {}),
    }),
  approve: (caller: CallerContext, orderId: string) =>
    callApiExplained<PaymentTransaction>('POST', `${orderPath(orderId)}/approval`, caller),
  resolveClaim: (
    caller: CallerContext,
    claimId: string,
    outcome: ClaimOutcome,
    refundTransactionId: string | null,
  ) =>
    callApiExplained<unknown>(
      'POST',
      `${ADMIN_PAYMENTS_PATH}/refund-claims/${encodeURIComponent(claimId)}/resolve`,
      caller,
      { outcome, ...(refundTransactionId ? { refundTransactionId } : {}) },
    ),
};
