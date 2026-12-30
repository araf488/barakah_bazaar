import {
  PaymentDirection,
  PaymentTransaction,
  PaymentTransactionStatus,
  Prisma,
} from '../../infra/prisma/prisma-client';
import { HOSTED_PAYMENT_METHODS, isHostedMethod } from './hosted-payment';
import { PaymentConstants } from './payment.constants';

/**
 * A PENDING refund row is in one of three states, told apart by what is already on the row:
 *
 * - **unanswered**, no `gatewayTransactionId`: the provider was asked and never clearly answered, so
 *   nothing may retry it;
 * - **followed**, with the provider's refund id: accepted there, and the sweep asks until it ends;
 * - **turned down**, with a `failureReason` too: accepted, then cancelled at the provider.
 */

/** Opened before these, a refund still PENDING is one only a person can finish. */
export interface StuckRefundCutoffs {
  readonly unansweredBefore: Date;
  readonly acceptedBefore: Date;
}

const MS_PER_MINUTE = PaymentConstants.SecondsPerMinute * PaymentConstants.MillisecondsPerSecond;
const OVERDUE_MS =
  PaymentConstants.RefundOverdueDays *
  PaymentConstants.HoursPerDay *
  PaymentConstants.MinutesPerHour *
  MS_PER_MINUTE;

export const stuckRefundCutoffs = (now: number): StuckRefundCutoffs => ({
  unansweredBefore: new Date(now - PaymentConstants.ReconcileAfterMinutes * MS_PER_MINUTE),
  acceptedBefore: new Date(now - OVERDUE_MS),
});

/**
 * Whether the sweep is still seeing this refund through, so nobody may settle it by hand: releasing
 * one the provider is working on would pay the customer twice.
 */
export const isRefundFollowed = (
  claim: Pick<PaymentTransaction, 'gatewayTransactionId' | 'failureReason' | 'createdAt'>,
  now: number,
): boolean =>
  claim.gatewayTransactionId !== null &&
  claim.failureReason === null &&
  claim.createdAt >= stuckRefundCutoffs(now).acceptedBefore;

/** Where an online refund that has not finished stands, for staff. */
export const RefundProgress = {
  /** Asked for a moment ago, or accepted and followed by the sweep: nothing for a person to do. */
  OnItsWay: 'ON_ITS_WAY',
  /** Only a person can finish it, after looking it up at the provider. */
  NeedsCheck: 'NEEDS_CHECK',
} as const;

export type RefundProgress = (typeof RefundProgress)[keyof typeof RefundProgress];

const pendingOnlineRefund = {
  method: { in: HOSTED_PAYMENT_METHODS },
  direction: PaymentDirection.REFUND,
  status: PaymentTransactionStatus.PENDING,
} satisfies Prisma.PaymentTransactionWhereInput;

const stuckConditions = (cutoffs: StuckRefundCutoffs): Prisma.PaymentTransactionWhereInput[] => [
  { gatewayTransactionId: null, createdAt: { lt: cutoffs.unansweredBefore } },
  { gatewayTransactionId: { not: null }, createdAt: { lt: cutoffs.acceptedBefore } },
  { failureReason: { not: null } },
];

/** The refunds only a person can finish. The same rule as {@link refundProgressOf}, as a query. */
export const stuckRefundWhere = (
  cutoffs: StuckRefundCutoffs,
): Prisma.PaymentTransactionWhereInput => ({
  ...pendingOnlineRefund,
  OR: stuckConditions(cutoffs),
});

/** The unfinished online refunds in one of the two states. */
export const refundProgressWhere = (
  progress: RefundProgress,
  now: number,
): Prisma.PaymentTransactionWhereInput => {
  const cutoffs = stuckRefundCutoffs(now);

  return progress === RefundProgress.NeedsCheck
    ? stuckRefundWhere(cutoffs)
    : { ...pendingOnlineRefund, NOT: { OR: stuckConditions(cutoffs) } };
};

/** Where a ledger row's refund stands; null for anything but an unfinished online refund. */
export const refundProgressOf = (
  row: Pick<
    PaymentTransaction,
    'method' | 'direction' | 'status' | 'gatewayTransactionId' | 'failureReason' | 'createdAt'
  >,
  now: number,
): RefundProgress | null => {
  if (
    !isHostedMethod(row.method) ||
    row.direction !== PaymentDirection.REFUND ||
    row.status !== PaymentTransactionStatus.PENDING
  ) {
    return null;
  }

  const { unansweredBefore, acceptedBefore } = stuckRefundCutoffs(now);
  const lastMoment = row.gatewayTransactionId === null ? unansweredBefore : acceptedBefore;

  return row.failureReason !== null || row.createdAt < lastMoment
    ? RefundProgress.NeedsCheck
    : RefundProgress.OnItsWay;
};
