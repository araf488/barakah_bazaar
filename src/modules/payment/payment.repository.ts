import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { PrismaErrorCodes } from '../../common/constants/app.constants';
import {
  OrderStatus,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  PaymentTransaction,
  PaymentTransactionStatus,
  Prisma,
} from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditLogRepository, AuditLogWriteData } from '../admin/audit-log.repository';
import { OrderConstants } from '../order/order.constants';
import { OrderWithDetail, PAYMENT_HELD, orderInclude } from '../order/order.repository';
import {
  CASH_PAYABLE_ONLINE,
  HOSTED_PAYMENTS,
  HOSTED_PAYMENT_METHODS,
  HostedPaymentMethod,
  MISMATCH_REASONS,
  isHostedMethod,
} from './hosted-payment';
import { HOSTED_METHODS_SQL, owingCte } from './owed.sql';
import { PaymentConstants } from './payment.constants';
import { StuckRefundCutoffs, stuckRefundWhere } from './refund-claim';

export interface RecordPaymentData {
  orderId: string;
  method: PaymentMethod;
  direction: PaymentDirection;
  status: PaymentTransactionStatus;
  amountPoysha: bigint;
  gatewayReference: string | null;
  /** On a refund the provider accepted but has not finished, the id the sweep follows it by. */
  gatewayTransactionId?: string | null;
  collectedBy: string | null;
  failureReason: string | null;
}

export interface PaymentPage {
  items: PaymentTransaction[];
  total: number;
}

/** What an order has actually taken and given back. */
export interface PaymentTotals {
  capturedPoysha: bigint;
  refundedPoysha: bigint;
}

/**
 * What an online attempt is opened with: the order, what it costs, and the provider's payment id.
 */
export interface HostedAttemptData {
  orderId: string;
  method: HostedPaymentMethod;
  amountPoysha: bigint;
  paymentId: string;
}

/** An online attempt and the number of the order it pays for. */
export interface AttemptWithOrderNumber {
  attempt: PaymentTransaction;
  orderNumber: string;
}

/** The two ways a PENDING attempt ends without money moving. */
export type ClosedAttemptStatus =
  typeof PaymentTransactionStatus.FAILED | typeof PaymentTransactionStatus.CANCELLED;

/** What a unique index refusing the row is reported as: the row already exists. */
export const PAYMENT_DUPLICATE = 'duplicate' as const;

/** What `claimRefund` answers when another pass already holds the refund for that charge. */
export const REFUND_CLAIMED = 'claimed' as const;

/** What `approveHold` answers when no payment on the order is waiting for approval. */
export const PAYMENT_NOT_HELD = 'not-held' as const;

/** What `createAttempt` answers when the order already opened its cap of online attempts. */
export const ATTEMPT_LIMIT = 'attempt-limit' as const;

/**
 * How a completed online payment landed.
 *
 * `confirmed` means the payment confirmed the order; `paid` that it paid a cash order staff had
 * confirmed already. `refund-due` means the money was captured but the order could not take it
 * (cancelled, out with the rider, or already paid). The capture is committed with no matching refund
 * row, which is exactly what the reconciliation sweep looks for.
 */
export type CaptureResult =
  | { kind: 'confirmed' | 'paid'; order: OrderWithDetail }
  | { kind: 'refund-due'; orderId: string }
  | { kind: 'already-settled' };

/** A captured online charge the business has no right to keep, and the order it belongs to. */
export interface RefundOwed {
  orderId: string;
  charge: PaymentTransaction;
  /**
   * What to give back from this charge: the smaller of what the order is owed and the charge
   * itself. Less than the charge when staff already refunded part of the order by hand.
   */
  amountPoysha: bigint;
  /**
   * True when the order is CANCELLED and this refund clears everything it is owed, so the
   * refund also marks its payment REFUNDED. A refund that leaves money owed does not.
   */
  markRefunded: boolean;
}

/** Whether an order is cancelled, and what it is still owed back by the §6 rule. */
export interface OrderOwed {
  cancelled: boolean;
  /** Owed now, with every PENDING refund claim netted as already given back (ruling R11). */
  owedPoysha: bigint;
  /**
   * The order was paid online and nothing of that payment is left with us, PENDING refunds counted as
   * given back. Only a full refund by staff does this: an automatic one never touches what a paid
   * order keeps.
   */
  emptied: boolean;
}

/**
 * Whether a refund of `amountPoysha` clears everything a cancelled order is owed, and so also
 * marks its payment REFUNDED. `owedBeforePoysha` is what the order is owed *before* this refund.
 * The one rule both the automatic refund and a staff resolution of a claim apply.
 */
export const refundClearsOrder = (
  cancelled: boolean,
  amountPoysha: bigint,
  owedBeforePoysha: bigint,
): boolean => cancelled && amountPoysha >= owedBeforePoysha;

/** Ledger rows of money taken on a provider's page: everything but cash. */
const IS_HOSTED = { in: HOSTED_PAYMENT_METHODS };

/** Leaves out a capture of the wrong amount or order, which never paid for the order (ruling R19). */
const IS_MATCHED = {
  OR: [{ failureReason: null }, { failureReason: { notIn: [...MISMATCH_REASONS] } }],
} satisfies Prisma.PaymentTransactionWhereInput;

/** The statuses of an attempt that ended without money, as far as we knew. */
const CLOSED_STATUSES: ClosedAttemptStatus[] = [
  PaymentTransactionStatus.FAILED,
  PaymentTransactionStatus.CANCELLED,
];

/** An attempt a completed payment may still be recorded on: any but one that already holds money. */
const IS_CAPTURABLE = { in: [PaymentTransactionStatus.PENDING, ...CLOSED_STATUSES] };

/** The order row as read under its lock. Enums come back as text. */
interface LockedOrderRow {
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
}

interface AttemptCountRow {
  attempt_count: number;
}

interface OrderOwedRow {
  cancelled: boolean;
  emptied: boolean;
  /** Cast to bigint in SQL; converted again in case the driver hands back text. */
  owed_poysha: bigint | string;
}

interface RefundOwedRow {
  order_id: string;
  charge_id: string;
  cancelled: boolean;
  /** Cast to bigint in SQL; converted again in case the driver hands back text. */
  owed_poysha: bigint | string;
}

@Injectable()
export class PaymentRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogRepository,
    @InjectPinoLogger(PaymentRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Writes the money movement **and** the order's summary status in one transaction.
   *
   * These cannot be two writes. An order marked PAID with no transaction row is money nobody
   * can trace; a captured row against an order still PENDING sends the customer a second
   * demand for cash they already handed over. Either both land or neither does.
   *
   * Both callers are a staff member moving money by hand, so the audit row is required and lands
   * in the same transaction. `audit` is given the new row because its id exists only by then.
   */
  async settle(
    data: RecordPaymentData,
    orderStatus: PaymentStatus | null,
    audit: (payment: PaymentTransaction) => AuditLogWriteData,
  ): Promise<PaymentTransaction | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const payment = await tx.paymentTransaction.create({
          data: {
            ...data,
            failureReason: PaymentRepository.trim(data.failureReason),
            capturedAt: data.status === PaymentTransactionStatus.CAPTURED ? new Date() : null,
          },
        });

        if (orderStatus) {
          await tx.order.update({
            where: { id: data.orderId },
            data: { paymentStatus: orderStatus },
          });
        }

        await this.auditLog.appendWithin(tx, audit(payment));

        return payment;
      });
    } catch (error) {
      // A duplicate gateway reference lands here: the unique index is what makes a replayed
      // webhook harmless, so this is an expected outcome rather than a surprise.
      this.logger.error(
        { err: error, orderId: data.orderId, direction: data.direction },
        'Exception occurred in PaymentRepository.settle',
      );
      return null;
    }
  }

  /**
   * Releases an order held over a payment the provider warned about, and records who did, in one
   * transaction. The release is conditional, so of two approvals only one is written; the other
   * answers {@link PAYMENT_NOT_HELD}. Answers the charge that paid for the order: the earliest one
   * captured, since any later one is refunded.
   */
  async approveHold(
    orderId: string,
    audit: (charge: PaymentTransaction) => AuditLogWriteData,
  ): Promise<PaymentTransaction | typeof PAYMENT_NOT_HELD | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const released = await tx.order.updateMany({
          where: { id: orderId, ...PAYMENT_HELD },
          data: { paymentHeldAt: null },
        });

        if (released.count === 0) {
          return PAYMENT_NOT_HELD;
        }

        const charge = await tx.paymentTransaction.findFirstOrThrow({
          where: {
            orderId,
            method: IS_HOSTED,
            direction: PaymentDirection.CHARGE,
            status: PaymentTransactionStatus.CAPTURED,
            ...IS_MATCHED,
          },
          orderBy: { capturedAt: 'asc' },
        });
        await this.auditLog.appendWithin(tx, audit(charge));

        return charge;
      });
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in PaymentRepository.approveHold',
      );
      return null;
    }
  }

  /** An existing row for this gateway reference, if the webhook has already been seen. */
  async findByReference(reference: string): Promise<PaymentTransaction | null | undefined> {
    try {
      return (
        (await this.prisma.paymentTransaction.findUnique({
          where: { gatewayReference: reference },
        })) ?? undefined
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in PaymentRepository.findByReference');
      return null;
    }
  }

  /** One ledger row by its id. */
  async findById(id: string): Promise<PaymentTransaction | null | undefined> {
    try {
      return (await this.prisma.paymentTransaction.findUnique({ where: { id } })) ?? undefined;
    } catch (error) {
      this.logger.error(
        { err: error, paymentId: id },
        'Exception occurred in PaymentRepository.findById',
      );
      return null;
    }
  }

  /**
   * Sums what an order has captured and refunded.
   *
   * Computed from the ledger rather than kept on the order, so the two can never disagree.
   * `method` narrows the sums to one payment method: staff cash and refund totals count only the
   * order's current method (ruling R16), so an online capture on an order switched to cash on
   * delivery neither pays for it nor can be handed back as cash. Omitted, every method counts.
   */
  async totalsForOrder(orderId: string, method?: PaymentMethod): Promise<PaymentTotals | null> {
    try {
      const rows = await this.prisma.paymentTransaction.groupBy({
        by: ['direction'],
        where: {
          orderId,
          status: PaymentTransactionStatus.CAPTURED,
          ...(method ? { method } : {}),
        },
        _sum: { amountPoysha: true },
      });

      const sumOf = (direction: PaymentDirection): bigint =>
        rows.find((row) => row.direction === direction)?._sum.amountPoysha ?? 0n;

      return {
        capturedPoysha: sumOf(PaymentDirection.CHARGE),
        refundedPoysha: sumOf(PaymentDirection.REFUND),
      };
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in PaymentRepository.totalsForOrder',
      );
      return null;
    }
  }

  /**
   * What an order's online refunds, automatic or by staff, have started but not yet completed. That money may
   * already be on its way back, so a staff refund nets it out rather than paying it twice.
   */
  async sumPendingRefundClaims(orderId: string): Promise<bigint | null> {
    try {
      const pending = await this.prisma.paymentTransaction.aggregate({
        where: {
          orderId,
          method: IS_HOSTED,
          direction: PaymentDirection.REFUND,
          status: PaymentTransactionStatus.PENDING,
        },
        _sum: { amountPoysha: true },
      });

      return pending._sum.amountPoysha ?? 0n;
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in PaymentRepository.sumPendingRefundClaims',
      );
      return null;
    }
  }

  /** The ledger for one order, oldest first: a payment history reads forwards. */
  async findForOrder(orderId: string): Promise<PaymentTransaction[] | null> {
    try {
      return await this.prisma.paymentTransaction.findMany({
        where: { orderId },
        orderBy: { createdAt: 'asc' },
      });
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in PaymentRepository.findForOrder',
      );
      return null;
    }
  }

  /** The whole ledger for staff, newest first. */
  async findPage(
    where: Prisma.PaymentTransactionWhereInput,
    skip: number,
    take: number,
  ): Promise<PaymentPage | null> {
    try {
      const [items, total] = await this.prisma.$transaction([
        this.prisma.paymentTransaction.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        }),
        this.prisma.paymentTransaction.count({ where }),
      ]);

      return { items, total };
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in PaymentRepository.findPage');
      return null;
    }
  }

  /**
   * How many online attempts the order opened within the cap window, on the database clock. Read
   * before the provider is asked for a checkout, so a capped order never costs a call to the
   * provider.
   */
  async countRecentAttempts(orderId: string): Promise<number | null> {
    try {
      const rows = await this.prisma.$queryRaw<AttemptCountRow[]>(
        PaymentRepository.recentAttemptsQuery(orderId),
      );
      return rows[0]?.attempt_count ?? 0;
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in PaymentRepository.countRecentAttempts',
      );
      return null;
    }
  }

  /**
   * Opens an online attempt and stretches the order's stock hold to cover it, in one transaction.
   *
   * The attempt cap is enforced here too, under a per-order advisory lock, so two starts racing
   * past the service's early count cannot both be recorded: at the cap it answers
   * {@link ATTEMPT_LIMIT} and writes nothing. Only live holds that would lapse before `holdUntil`
   * move, and only forwards: a hold that already runs longer is left alone. A payment id already
   * recorded answers {@link PAYMENT_DUPLICATE}.
   */
  async createAttempt(
    data: HostedAttemptData,
    holdUntil: Date,
  ): Promise<PaymentTransaction | typeof PAYMENT_DUPLICATE | typeof ATTEMPT_LIMIT | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // $executeRaw, not $queryRaw: the function returns void, which adapter-pg cannot
        // deserialise.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${data.orderId}, 0))`;
        const [counted] = await tx.$queryRaw<AttemptCountRow[]>(
          PaymentRepository.recentAttemptsQuery(data.orderId),
        );

        if ((counted?.attempt_count ?? 0) >= PaymentConstants.MaxAttemptsPerOrder) {
          return ATTEMPT_LIMIT;
        }

        const attempt = await tx.paymentTransaction.create({
          data: {
            orderId: data.orderId,
            method: data.method,
            direction: PaymentDirection.CHARGE,
            status: PaymentTransactionStatus.PENDING,
            amountPoysha: data.amountPoysha,
            gatewayReference: data.paymentId,
          },
        });

        await tx.stockReservation.updateMany({
          where: {
            referenceType: OrderConstants.HoldReferenceType,
            referenceId: data.orderId,
            releasedAt: null,
            expiresAt: { lt: holdUntil },
          },
          data: { expiresAt: holdUntil },
        });

        return attempt;
      });
    } catch (error) {
      if (PaymentRepository.isUniqueViolation(error)) {
        this.logger.info({ orderId: data.orderId }, 'Online attempt already recorded');
        return PAYMENT_DUPLICATE;
      }

      this.logger.error(
        { err: error, orderId: data.orderId },
        'Exception occurred in PaymentRepository.createAttempt',
      );
      return null;
    }
  }

  /** The online attempt the provider knows by this payment id. */
  async findAttemptByPaymentId(paymentId: string): Promise<PaymentTransaction | null | undefined> {
    try {
      return (
        (await this.prisma.paymentTransaction.findFirst({
          where: {
            gatewayReference: paymentId,
            method: IS_HOSTED,
            direction: PaymentDirection.CHARGE,
          },
        })) ?? undefined
      );
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PaymentRepository.findAttemptByPaymentId',
      );
      return null;
    }
  }

  /**
   * The same attempt `findAttemptByPaymentId` finds, with the number of the order it pays for,
   * which is what the callback redirect quotes back to the customer.
   */
  async findAttemptWithOrderNumber(
    paymentId: string,
  ): Promise<AttemptWithOrderNumber | null | undefined> {
    try {
      const row = await this.prisma.paymentTransaction.findFirst({
        where: {
          gatewayReference: paymentId,
          method: IS_HOSTED,
          direction: PaymentDirection.CHARGE,
        },
        include: { order: { select: { orderNumber: true } } },
      });

      if (!row) {
        return undefined;
      }

      const { order, ...attempt } = row;
      return { attempt, orderNumber: order.orderNumber };
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PaymentRepository.findAttemptWithOrderNumber',
      );
      return null;
    }
  }

  /**
   * Ends a still-PENDING attempt without money moving.
   *
   * Conditional on PENDING, so an attempt settled by someone else is never overwritten.
   * `false` means it was no longer PENDING.
   */
  async closeAttempt(
    id: string,
    status: ClosedAttemptStatus,
    reason: string,
  ): Promise<boolean | null> {
    try {
      const closed = await this.prisma.paymentTransaction.updateMany({
        where: { id, status: PaymentTransactionStatus.PENDING },
        data: { status, failureReason: PaymentRepository.trim(reason) },
      });

      return closed.count === 1;
    } catch (error) {
      this.logger.error(
        { err: error, attemptId: id, status },
        'Exception occurred in PaymentRepository.closeAttempt',
      );
      return null;
    }
  }

  /**
   * Captures a completed attempt and, when the order can take the money, confirms it as paid.
   *
   * One transaction. The attempt moves to CAPTURED conditionally, so only one caller ever gets past
   * the first step. An attempt already closed FAILED or CANCELLED is captured too: the customer paid
   * after we gave up on it, and the provider's word that money moved outweighs ours. The order row is
   * then locked, and takes the money only when it can (see {@link PaymentRepository.takesPayment})
   * and no other online charge was captured for it. PAID is written with CONFIRMED: the reservation
   * sweeper never cancels a PAID order. Anything else commits the capture alone and answers
   * `refund-due`.
   *
   * A cash order becomes one paid online by this method in the same write, and not a moment earlier:
   * a payment that was only started, or that failed, leaves it a cash order.
   *
   * `held` marks the paid order as waiting for staff: see {@link approveHold}.
   */
  async captureAttempt(
    id: string,
    transactionId: string,
    held: boolean,
  ): Promise<CaptureResult | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const captured = await tx.paymentTransaction.updateMany({
          where: {
            id,
            method: IS_HOSTED,
            direction: PaymentDirection.CHARGE,
            status: IS_CAPTURABLE,
          },
          data: {
            status: PaymentTransactionStatus.CAPTURED,
            gatewayTransactionId: transactionId,
            capturedAt: new Date(),
            // Why an earlier try failed says nothing about the one that paid.
            failureReason: null,
          },
        });

        if (captured.count === 0) {
          return { kind: 'already-settled' } as const;
        }

        const attempt = await tx.paymentTransaction.findUniqueOrThrow({ where: { id } });
        return await PaymentRepository.payIfEligible(tx, attempt, held);
      });
    } catch (error) {
      // The transaction id is unique: a second row claiming it means this payment was already
      // recorded. A provider does not reuse a transaction id across payments, so money may have
      // been taken that this attempt can never capture: error level, and the sweep reports the
      // attempt as stuck (M-6).
      if (PaymentRepository.isUniqueViolation(error)) {
        this.logger.error(
          { err: error, attemptId: id },
          'Online transaction already recorded on another row; the attempt stays uncaptured until a person reconciles it',
        );
        return { kind: 'already-settled' };
      }

      this.logger.error(
        { err: error, attemptId: id },
        'Exception occurred in PaymentRepository.captureAttempt',
      );
      return null;
    }
  }

  /**
   * Captures an attempt the provider completed for a different amount, currency or order (ruling
   * R19).
   *
   * The money was taken, so the row must say so: to CAPTURED from whatever {@link captureAttempt}
   * would capture, conditionally, with the
   * transaction id, the capture time and the amount **the provider reported** rather than the order
   * total, so the owed query gives back exactly what was taken. `mismatchReason` is the method's own,
   * and marks the row as a mismatch: it never paid for the order, so it does not count against a later correct payment.
   * The order is never touched; the capture is left owed, which is what the automatic refund looks
   * for. `false` means the attempt was already captured.
   */
  async captureMismatched(
    id: string,
    transactionId: string,
    reportedAmountPoysha: bigint,
    mismatchReason: string,
  ): Promise<boolean | null> {
    try {
      const captured = await this.prisma.paymentTransaction.updateMany({
        where: {
          id,
          method: IS_HOSTED,
          direction: PaymentDirection.CHARGE,
          status: IS_CAPTURABLE,
        },
        data: {
          status: PaymentTransactionStatus.CAPTURED,
          gatewayTransactionId: transactionId,
          capturedAt: new Date(),
          amountPoysha: reportedAmountPoysha,
          failureReason: mismatchReason,
        },
      });

      return captured.count === 1;
    } catch (error) {
      // A transaction id already on another row lands here too, at error: money was taken and this
      // attempt stays as it is until a person looks.
      this.logger.error(
        { err: error, attemptId: id },
        'Exception occurred in PaymentRepository.captureMismatched',
      );
      return null;
    }
  }

  /**
   * Claims an automatic refund of a captured online charge **before** the provider is asked for it.
   *
   * Inserts a PENDING REFUND row whose `gateway_reference` is the prefix plus the charge's
   * transaction id. That reference is unique, so exactly one caller can hold the claim for a
   * charge: any other pass (the inline settle refund, a sweeper, another replica) gets
   * {@link REFUND_CLAIMED} and must not call the provider. A PENDING claim moves no totals (they count
   * CAPTURED rows), but the owed query treats it as in flight. `amountPoysha` must be positive and
   * within the charge.
   */
  async claimRefund(
    orderId: string,
    charge: PaymentTransaction,
    amountPoysha: bigint,
  ): Promise<PaymentTransaction | typeof REFUND_CLAIMED | null> {
    try {
      if (!PaymentRepository.isRefundableFrom(charge, amountPoysha)) {
        this.logger.error(
          { orderId, chargeId: charge.id },
          'Automatic refund does not fit its online charge',
        );
        return null;
      }

      return await this.prisma.paymentTransaction.create({
        data: {
          orderId,
          method: charge.method,
          direction: PaymentDirection.REFUND,
          status: PaymentTransactionStatus.PENDING,
          amountPoysha,
          gatewayReference:
            PaymentConstants.AutoRefundReferencePrefix + charge.gatewayTransactionId,
          collectedBy: null,
        },
      });
    } catch (error) {
      if (PaymentRepository.isUniqueViolation(error)) {
        this.logger.info({ orderId, chargeId: charge.id }, 'Online refund already claimed');
        return REFUND_CLAIMED;
      }

      this.logger.error(
        { err: error, orderId, chargeId: charge.id },
        'Exception occurred in PaymentRepository.claimRefund',
      );
      return null;
    }
  }

  /**
   * Records that the provider accepted a claimed refund and will finish it later: the claim stays
   * PENDING and takes the provider's refund id, which is what the sweep asks about from then on.
   * `false` means the claim was no longer waiting for an answer.
   */
  async acceptRefund(claimId: string, refundReference: string): Promise<boolean | null> {
    try {
      const accepted = await this.prisma.paymentTransaction.updateMany({
        where: {
          id: claimId,
          direction: PaymentDirection.REFUND,
          status: PaymentTransactionStatus.PENDING,
          gatewayTransactionId: null,
        },
        data: { gatewayTransactionId: refundReference },
      });

      return accepted.count === 1;
    } catch (error) {
      this.logger.error(
        { err: error, claimId },
        'Exception occurred in PaymentRepository.acceptRefund',
      );
      return null;
    }
  }

  /**
   * Records that the provider turned down a refund it had accepted. The row stays PENDING, so the
   * money still counts as on its way and nothing refunds it again by itself: whoever cancelled it at
   * the provider may have had a reason, so a person decides.
   */
  async markRefundTurnedDown(claimId: string, reason: string): Promise<boolean | null> {
    try {
      const marked = await this.prisma.paymentTransaction.updateMany({
        where: {
          id: claimId,
          direction: PaymentDirection.REFUND,
          status: PaymentTransactionStatus.PENDING,
        },
        data: { failureReason: PaymentRepository.trim(reason) },
      });

      return marked.count === 1;
    } catch (error) {
      this.logger.error(
        { err: error, claimId },
        'Exception occurred in PaymentRepository.markRefundTurnedDown',
      );
      return null;
    }
  }

  /**
   * Records that the provider gave the claimed money back: the claim moves PENDING → CAPTURED with
   * the provider's refund id (null when the provider gave none) and, when `markRefunded`, the
   * order's payment becomes REFUNDED, in one transaction. `false` means the claim was no longer
   * PENDING.
   *
   * The order is marked only once no other refund claim on it is still PENDING (M-9): with two
   * charges, the refund that clears the owed sum must not call the order REFUNDED while the other
   * charge's refund is unresolved. The mark then falls to whichever claim finishes last, so that
   * one marks it when the order is cancelled and owes nothing, whatever it was told when claimed. The
   * same goes for the last refund to empty a paid order, which is how a full staff refund the provider
   * took days over marks its order.
   *
   * `audit`, when a person resolved the claim (ruling R18), is appended in the same transaction, so
   * the claim never changes without its record. A refund transaction id already on another row
   * answers {@link PAYMENT_DUPLICATE}.
   */
  async completeRefund(
    claimId: string,
    refundTransactionId: string | null,
    markRefunded: boolean,
    audit?: AuditLogWriteData,
  ): Promise<boolean | typeof PAYMENT_DUPLICATE | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const completed = await tx.paymentTransaction.updateMany({
          where: {
            id: claimId,
            direction: PaymentDirection.REFUND,
            status: PaymentTransactionStatus.PENDING,
          },
          data: {
            status: PaymentTransactionStatus.CAPTURED,
            capturedAt: new Date(),
            gatewayTransactionId: refundTransactionId,
          },
        });

        if (completed.count === 0) {
          return false;
        }

        const claim = await tx.paymentTransaction.findUniqueOrThrow({ where: { id: claimId } });

        if (await PaymentRepository.refundsOrder(tx, claim, markRefunded)) {
          await tx.order.update({
            where: { id: claim.orderId },
            data: { paymentStatus: PaymentStatus.REFUNDED },
          });
        }

        if (audit) {
          await this.auditLog.appendWithin(tx, audit);
        }

        return true;
      });
    } catch (error) {
      if (PaymentRepository.isUniqueViolation(error)) {
        this.logger.warn({ claimId }, 'Online refund transaction already recorded on another row');
        return PAYMENT_DUPLICATE;
      }

      this.logger.error(
        { err: error, claimId },
        'Exception occurred in PaymentRepository.completeRefund',
      );
      return null;
    }
  }

  /**
   * Gives up a claim the provider definitively refused, so a later pass may try again. Only a
   * PENDING REFUND row is ever removed; a completed refund is never deleted. `audit`, when a person
   * resolved the claim as not refunded (ruling R18), is appended in the same transaction.
   */
  async releaseRefundClaim(claimId: string, audit?: AuditLogWriteData): Promise<boolean | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const released = await tx.paymentTransaction.deleteMany({
          where: {
            id: claimId,
            direction: PaymentDirection.REFUND,
            status: PaymentTransactionStatus.PENDING,
          },
        });

        if (released.count !== 1) {
          return false;
        }

        if (audit) {
          await this.auditLog.appendWithin(tx, audit);
        }

        return true;
      });
    } catch (error) {
      this.logger.error(
        { err: error, claimId },
        'Exception occurred in PaymentRepository.releaseRefundClaim',
      );
      return null;
    }
  }

  /** One method's attempts still PENDING that were opened before `olderThan`, oldest first. */
  async findPendingAttempts(
    method: HostedPaymentMethod,
    olderThan: Date,
    take: number,
  ): Promise<PaymentTransaction[] | null> {
    try {
      return await this.prisma.paymentTransaction.findMany({
        where: {
          method,
          direction: PaymentDirection.CHARGE,
          status: PaymentTransactionStatus.PENDING,
          createdAt: { lt: olderThan },
        },
        orderBy: { createdAt: 'asc' },
        take,
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PaymentRepository.findPendingAttempts',
      );
      return null;
    }
  }

  /**
   * One method's attempts closed without money since `closedAfter`, the longest closed first. Nothing
   * else writes to a closed attempt, so its last change is when it closed.
   */
  async findClosedAttempts(
    method: HostedPaymentMethod,
    closedAfter: Date,
    take: number,
  ): Promise<PaymentTransaction[] | null> {
    try {
      return await this.prisma.paymentTransaction.findMany({
        where: {
          method,
          direction: PaymentDirection.CHARGE,
          status: { in: CLOSED_STATUSES },
          updatedAt: { gt: closedAfter },
        },
        orderBy: { updatedAt: 'asc' },
        take,
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PaymentRepository.findClosedAttempts',
      );
      return null;
    }
  }

  /** One method's refunds the provider accepted and has not finished or turned down, oldest first. */
  async findAcceptedRefunds(
    method: HostedPaymentMethod,
    take: number,
  ): Promise<PaymentTransaction[] | null> {
    try {
      return await this.prisma.paymentTransaction.findMany({
        where: {
          method,
          direction: PaymentDirection.REFUND,
          status: PaymentTransactionStatus.PENDING,
          gatewayTransactionId: { not: null },
          failureReason: null,
        },
        orderBy: { createdAt: 'asc' },
        take,
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PaymentRepository.findAcceptedRefunds',
      );
      return null;
    }
  }

  /**
   * PENDING online refunds only a person can finish, oldest first: never clearly answered, turned down
   * after being accepted, or accepted too long ago. Money may already have moved, so these are read to
   * be reported, never to be released.
   */
  async findStaleRefundClaims(
    cutoffs: StuckRefundCutoffs,
    take: number,
  ): Promise<PaymentTransaction[] | null> {
    try {
      return await this.prisma.paymentTransaction.findMany({
        where: stuckRefundWhere(cutoffs),
        orderBy: { createdAt: 'asc' },
        take,
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PaymentRepository.findStaleRefundClaims',
      );
      return null;
    }
  }

  /** How many `findStaleRefundClaims` would list with no limit. */
  async countStaleRefundClaims(cutoffs: StuckRefundCutoffs): Promise<number | null> {
    try {
      return await this.prisma.paymentTransaction.count({
        where: stuckRefundWhere(cutoffs),
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PaymentRepository.countStaleRefundClaims',
      );
      return null;
    }
  }

  /**
   * Orders holding online money they have no right to keep, each with the newest captured online
   * charge that has not been refunded yet and how much of it to give back. Spec §6:
   *
   * ```
   * kept = order.total  if CONFIRMED-or-later, paid online and payment_status = PAID; else 0
   * owed = Σ CAPTURED online charges − Σ CAPTURED online refunds − kept
   * ```
   *
   * Computed in SQL so the `owed > 0` filter runs before the batch limit: every paid online
   * order has an unrefunded charge, and filtering after the limit would let those fill the
   * batch and starve the orders that are actually owed. Only a charge by `method` is offered, because
   * only the provider that took a payment can give it back.
   */
  async findRefundsOwed(method: HostedPaymentMethod, take: number): Promise<RefundOwed[] | null> {
    try {
      return await this.loadRefundsOwed(PaymentRepository.refundsOwedQuery(method, take, null));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in PaymentRepository.findRefundsOwed');
      return null;
    }
  }

  /**
   * What one order is owed back right now, by the same §6 rule as {@link findRefundsOwed}:
   * its newest unrefunded captured online charge and how much of it to give back. Used straight
   * after a capture the order could not take, so that refund and the sweeper's agree on the
   * amount and on whether it clears the order. `undefined` means nothing is owed.
   */
  async findRefundOwedForOrder(
    method: HostedPaymentMethod,
    orderId: string,
  ): Promise<RefundOwed | null | undefined> {
    try {
      const [entry] = await this.loadRefundsOwed(
        PaymentRepository.refundsOwedQuery(method, 1, orderId),
      );
      return entry;
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in PaymentRepository.findRefundOwedForOrder',
      );
      return null;
    }
  }

  /**
   * Whether one order is cancelled and what it is owed back right now, by the same §6 rule as
   * {@link findRefundsOwed}, PENDING claims netted. Read when a person resolves a claim, so the
   * claim marks the order REFUNDED exactly when the sweep would have. `undefined` means the
   * order has no online money at all.
   */
  async findOwedForOrder(orderId: string): Promise<OrderOwed | null | undefined> {
    try {
      const [row] = await this.prisma.$queryRaw<OrderOwedRow[]>(
        PaymentRepository.orderOwedQuery(orderId),
      );

      return row
        ? {
            cancelled: row.cancelled,
            owedPoysha: BigInt(row.owed_poysha),
            emptied: row.emptied,
          }
        : undefined;
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in PaymentRepository.findOwedForOrder',
      );
      return null;
    }
  }

  /** Runs an owed query and pairs each row with its charge, keeping the query's ranking. */
  private async loadRefundsOwed(query: Prisma.Sql): Promise<RefundOwed[]> {
    const rows = await this.prisma.$queryRaw<RefundOwedRow[]>(query);

    if (rows.length === 0) {
      return [];
    }

    const charges = await this.prisma.paymentTransaction.findMany({
      where: { id: { in: rows.map((row) => row.charge_id) } },
    });
    const chargeById = new Map(charges.map((charge) => [charge.id, charge]));

    return rows.flatMap((row) => {
      const charge = chargeById.get(row.charge_id);
      return charge ? [PaymentRepository.toRefundOwed(row, charge)] : [];
    });
  }

  /**
   * Refunds at most what the order is owed, so a staff refund taken by hand is never paid out
   * twice, and marks the order REFUNDED only with the refund that clears the debt.
   */
  private static toRefundOwed(row: RefundOwedRow, charge: PaymentTransaction): RefundOwed {
    const owed = BigInt(row.owed_poysha);
    const amountPoysha = owed < charge.amountPoysha ? owed : charge.amountPoysha;

    return {
      orderId: row.order_id,
      charge,
      amountPoysha,
      markRefunded: refundClearsOrder(row.cancelled, amountPoysha, owed),
    };
  }

  /**
   * Whether completing `claim` marks its order REFUNDED. The order row is locked first, so two
   * claims completing at once take turns and the second sees the first one committed: neither can
   * leave the mark to the other. Only with no other PENDING claim left does it mark; then this refund
   * was the clearing one, or a clearing one finished before it and deferred, or it gave back the last
   * of what a paid order held.
   */
  private static async refundsOrder(
    tx: Prisma.TransactionClient,
    claim: PaymentTransaction,
    markRefunded: boolean,
  ): Promise<boolean> {
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${claim.orderId}::uuid FOR UPDATE`;

    const othersPending = await tx.paymentTransaction.count({
      where: {
        orderId: claim.orderId,
        method: IS_HOSTED,
        direction: PaymentDirection.REFUND,
        status: PaymentTransactionStatus.PENDING,
        id: { not: claim.id },
      },
    });

    if (othersPending > 0) {
      return false;
    }

    if (markRefunded) {
      return true;
    }

    const [owed] = await tx.$queryRaw<OrderOwedRow[]>(
      PaymentRepository.orderOwedQuery(claim.orderId),
    );
    return owed?.emptied === true || (owed?.cancelled === true && BigInt(owed.owed_poysha) <= 0n);
  }

  /** A refund row must name its charge's transaction id and stay within the charge. */
  private static isRefundableFrom(charge: PaymentTransaction, amountPoysha: bigint): boolean {
    return (
      charge.gatewayTransactionId !== null &&
      amountPoysha > 0n &&
      amountPoysha <= charge.amountPoysha
    );
  }

  /**
   * Whether an order as it stands may keep money by this method: one waiting for exactly that payment,
   * or a cash order the rider has not taken yet. Cash is only ever collected after that point, so an
   * order this lets through has none.
   */
  private static takesPayment(order: LockedOrderRow, method: PaymentMethod): boolean {
    if (order.payment_status === PaymentStatus.PAID) {
      return false;
    }

    return order.payment_method === PaymentMethod.CASH_ON_DELIVERY
      ? CASH_PAYABLE_ONLINE.includes(order.status)
      : order.payment_method === method && order.status === OrderStatus.PLACED;
  }

  /**
   * The second half of a capture, under the order row lock.
   *
   * `FOR UPDATE` re-reads the latest committed row, so a concurrent cancel or a concurrent
   * capture of another attempt is seen here rather than raced.
   */
  private static async payIfEligible(
    tx: Prisma.TransactionClient,
    attempt: PaymentTransaction,
    held: boolean,
  ): Promise<CaptureResult> {
    const orderId = attempt.orderId;
    const refundDue = { kind: 'refund-due', orderId } as const;

    const [order] = await tx.$queryRaw<LockedOrderRow[]>`
      SELECT status::text AS status, payment_method::text AS payment_method,
        payment_status::text AS payment_status
      FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;

    if (!order || !PaymentRepository.takesPayment(order, attempt.method)) {
      return refundDue;
    }

    const otherCaptures = await tx.paymentTransaction.count({
      where: {
        orderId,
        method: IS_HOSTED,
        direction: PaymentDirection.CHARGE,
        status: PaymentTransactionStatus.CAPTURED,
        id: { not: attempt.id },
        // A mismatched capture is refunded, and must not stop the customer's correct payment from
        // confirming the order.
        ...IS_MATCHED,
      },
    });

    if (otherCaptures > 0) {
      return refundDue;
    }

    const confirms = order.status === OrderStatus.PLACED;
    const status = confirms ? OrderStatus.CONFIRMED : order.status;
    const paid = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: {
        status,
        paymentMethod: attempt.method,
        paymentStatus: PaymentStatus.PAID,
        ...(held ? { paymentHeldAt: new Date() } : {}),
      },
    });

    // Cannot miss under the row lock; checked so a surprise can never confirm half an order.
    if (paid.count === 0) {
      return refundDue;
    }

    await tx.orderEvent.create({
      data: {
        orderId,
        fromStatus: order.status,
        toStatus: status,
        actorId: null,
        note: isHostedMethod(attempt.method) ? HOSTED_PAYMENTS[attempt.method].paidNote : null,
      },
    });

    return {
      kind: confirms ? 'confirmed' : 'paid',
      order: await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude }),
    };
  }

  /**
   * The §6 owed query. Enum columns are compared as text so every value is a bound parameter. A
   * charge counts as refunded when a REFUND row of any status carries the auto-refund reference
   * built from its transaction id, so a PENDING claim keeps it from being chosen again; the lateral
   * join drops orders that have no such charge left. A PENDING claim is also netted as given back:
   * otherwise, while the newest charge's refund is in flight, the next-newest charge would look
   * owed and be refunded as well. `owed_poysha` is cast to bigint because `SUM(bigint)` is numeric.
   * `orderId` narrows it to one order.
   */
  private static refundsOwedQuery(
    method: HostedPaymentMethod,
    take: number,
    orderId: string | null,
  ): Prisma.Sql {
    const onlyOrder = orderId ? Prisma.sql`AND w.order_id = ${orderId}::uuid` : Prisma.empty;

    return Prisma.sql`
      ${owingCte()}
      SELECT w.order_id::text AS order_id, newest.id::text AS charge_id, w.cancelled,
        w.owed_poysha
      FROM owing w
      JOIN LATERAL (
        SELECT c.id, c.captured_at, c.created_at
        FROM payment_transactions c
        WHERE c.order_id = w.order_id
          AND c.method::text = ${method}
          AND c.direction::text = ${PaymentDirection.CHARGE}
          AND c.status::text = ${PaymentTransactionStatus.CAPTURED}
          AND c.gateway_transaction_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM payment_transactions r
            WHERE r.direction::text = ${PaymentDirection.REFUND}
              AND r.gateway_reference =
                ${PaymentConstants.AutoRefundReferencePrefix}::text || c.gateway_transaction_id
          )
        ORDER BY c.captured_at DESC, c.created_at DESC, c.id DESC
        LIMIT 1
      ) newest ON TRUE
      WHERE w.owed_poysha > 0 ${onlyOrder}
      ORDER BY newest.captured_at ASC, w.order_id
      LIMIT ${take}`;
  }

  /**
   * The order's online charges opened within the cap window. `now()` is the database clock, so
   * every replica counts the same window whatever its own clock says.
   */
  private static recentAttemptsQuery(orderId: string): Prisma.Sql {
    return Prisma.sql`
      SELECT count(*)::int AS attempt_count FROM payment_transactions
      WHERE order_id = ${orderId}::uuid
        AND method::text IN (${HOSTED_METHODS_SQL})
        AND direction::text = ${PaymentDirection.CHARGE}
        AND created_at > now() - make_interval(hours => ${PaymentConstants.AttemptCapWindowHours})`;
  }

  /** The owed amount of one order, owed or not, by the same CTE as the batch query. */
  private static orderOwedQuery(orderId: string): Prisma.Sql {
    return Prisma.sql`
      ${owingCte()}
      SELECT w.cancelled, w.owed_poysha, w.emptied
      FROM owing w WHERE w.order_id = ${orderId}::uuid`;
  }

  private static isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === PrismaErrorCodes.UniqueConstraint
    );
  }

  /** Keeps a gateway response body out of the column. */
  private static trim(reason: string | null): string | null {
    return reason ? reason.slice(0, PaymentConstants.MaxFailureLength) : null;
  }
}
