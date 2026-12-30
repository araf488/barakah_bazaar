import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../../config';
import { PaymentTransaction, PaymentTransactionStatus } from '../../infra/prisma/prisma-client';
import { NotificationService } from '../notification/notification.service';
import { HostedCheckoutService } from './hosted-checkout.service';
import {
  HOSTED_PAYMENTS,
  HostedPaymentMethod,
  hostedMethodFor,
  hostedProfileOf,
} from './hosted-payment';
import { PaymentConstants, PaymentTokens, SettleResults } from './payment.constants';
import { PaymentRepository, RefundOwed } from './payment.repository';
import { CheckoutOutcome, PaymentGateway } from './ports/payment-gateway.port';
import { stuckRefundCutoffs } from './refund-claim';
import { SetAside } from './set-aside';

const MS_PER_MINUTE = PaymentConstants.SecondsPerMinute * PaymentConstants.MillisecondsPerSecond;
const MS_PER_HOUR = PaymentConstants.MinutesPerHour * MS_PER_MINUTE;
const ABANDON_AFTER_MS = PaymentConstants.AbandonAfterHours * MS_PER_HOUR;
const RECONCILE_AFTER_MS = PaymentConstants.ReconcileAfterMinutes * MS_PER_MINUTE;
const REFUND_COOLDOWN_MS = PaymentConstants.RefundRetryCooldownMinutes * MS_PER_MINUTE;
const ATTEMPT_COOLDOWN_MS = PaymentConstants.ReconcileRetryCooldownMinutes * MS_PER_MINUTE;
const CLOSED_WATCH_MS = PaymentConstants.ClosedAttemptWatchHours * MS_PER_HOUR;
const CLOSED_RECHECK_MS = PaymentConstants.ClosedAttemptRecheckMinutes * MS_PER_MINUTE;
const REFUND_FOLLOW_UP_MS = PaymentConstants.RefundFollowUpMinutes * MS_PER_MINUTE;

/**
 * How one attempt ended up in a pass. `open` means the provider has not decided yet; `stuck` means
 * the provider says it completed but the ledger could not capture it, which only a person can
 * resolve.
 */
type AttemptVerdict = 'settled' | 'open' | 'stuck' | 'failed';

/** How one followed refund ended up in a pass. `waiting` means the provider has not finished it. */
type RefundVerdict = 'finished' | 'waiting' | 'failed';

/**
 * Running counts for one pass, logged when it finishes. A refund the provider only accepted counts as
 * `refunded` in the pass that asked for it, and again in the pass that found it finished.
 */
interface SweepTally {
  examined: number;
  settled: number;
  refunded: number;
  failed: number;
}

/**
 * Finishes the online payments the customer's browser never reported back (spec §6).
 *
 * Five jobs per pass: ask the provider about attempts still PENDING and settle what it says; ask
 * again about attempts closed lately, where its page lets the customer pay after all; ask how the
 * refunds it accepted are getting on; give back money an order is owed; and report what only a person
 * can finish. A stuck refund claim is **never** released or retried here: money may already have moved,
 * and a retry could pay out twice.
 *
 * Only the configured provider is asked, and only about its own method's rows. Another provider's wait
 * until it is configured again.
 *
 * An attempt is never abandoned without asking the provider first: one older than the abandonment
 * window is closed FAILED only when the provider explicitly answers `pending`. An `error` answer
 * (the provider unreachable, or a reply that could not be read, which can be a completed payment)
 * never closes anything: the attempt stays PENDING, is logged at error, and is asked about again. A
 * `completed` answer goes through `settle`, which confirms or refunds, because closing it would
 * lose money the provider already took.
 *
 * Same shape as the reservation sweeper: a plain interval, `unref`'d, never rethrows. Two
 * instances sweeping at once is harmless, since every step is conditional or claim-guarded.
 */
@Injectable()
export class PaymentReconciliationSweeper implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  /** Attempts the provider left undecided. */
  private readonly undecidedAttempts = new SetAside(ATTEMPT_COOLDOWN_MS);

  /** Closed attempts just asked about again. */
  private readonly recheckedAttempts = new SetAside(CLOSED_RECHECK_MS);

  /** Refunds the provider was just asked about and has not finished. */
  private readonly followedRefunds = new SetAside(REFUND_FOLLOW_UP_MS);

  /** Charges whose refund just failed. */
  private readonly failedRefunds = new SetAside(REFUND_COOLDOWN_MS);

  /**
   * True while a pass runs on this instance. A pass can outlast the interval (fifty provider
   * queries, then fifty refunds), and an overlapping one only doubles the calls to the provider, so
   * the next tick is skipped instead. Per instance: replicas still overlap, which claims and
   * conditional writes keep safe.
   */
  private passRunning = false;

  constructor(
    private readonly payments: PaymentRepository,
    private readonly checkout: HostedCheckoutService,
    @Inject(PaymentTokens.PaymentGateway) private readonly gateway: PaymentGateway,
    private readonly notifications: NotificationService,
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(PaymentReconciliationSweeper.name) private readonly logger: PinoLogger,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(
      () => void this.sweep(),
      PaymentConstants.ReconcileIntervalMinutes * MS_PER_MINUTE,
    );

    // Never hold the process open for the next tick; shutdown should not wait on a timer.
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  /** One pass. Public so the suite and any future queue worker can drive it directly. */
  async sweep(): Promise<void> {
    // Checked before the try, so a skipped tick never reaches the `finally` that would clear the
    // flag of the pass still running.
    if (this.passRunning) {
      this.logger.warn('Payment reconciliation is still running; skipping this tick');
      return;
    }

    this.passRunning = true;
    try {
      const method = hostedMethodFor(this.config.get('PAYMENT_PROVIDER', { infer: true }));

      if (method === null) {
        return;
      }

      const now = Date.now();
      const tally: SweepTally = { examined: 0, settled: 0, refunded: 0, failed: 0 };

      const stuckAttemptIds = [
        ...(await this.reconcileAttempts(method, now, tally)),
        ...(await this.recheckClosed(method, now, tally)),
      ];
      // Before new refunds are asked for, so that none is asked about seconds after it was accepted.
      await this.followRefunds(method, now, tally);
      await this.refundOwed(method, now, tally);
      await this.reportStuck(now, stuckAttemptIds);

      if (tally.examined > 0) {
        this.logger.info(tally, 'Payment reconciliation finished');
      }
    } catch (error) {
      // Never rethrow. An unhandled rejection from a timer callback takes the process down,
      // and a failed sweep costs nothing that the next tick cannot recover.
      this.logger.error({ err: error }, 'Exception occurred in PaymentReconciliationSweeper.sweep');
    } finally {
      this.passRunning = false;
    }
  }

  /**
   * Ask the provider about each attempt still PENDING after the grace period. Answers the
   * ids of attempts the provider completed but the ledger could not capture, for the stuck report.
   */
  private async reconcileAttempts(
    method: HostedPaymentMethod,
    now: number,
    tally: SweepTally,
  ): Promise<string[]> {
    const attempts = await this.undecidedAttempts.batch(
      now,
      (take) => this.payments.findPendingAttempts(method, new Date(now - RECONCILE_AFTER_MS), take),
      (attempt) => attempt.id,
    );

    if (attempts === null) {
      this.logger.warn('Payment reconciliation could not read pending attempts; will retry');
      return [];
    }

    const stuck: string[] = [];

    for (const attempt of attempts) {
      tally.examined += 1;
      const verdict = await this.reconcileAttempt(attempt, now);

      if (verdict === 'stuck') {
        stuck.push(attempt.id);
      }

      if (verdict === 'open' || verdict === 'stuck') {
        this.undecidedAttempts.add(attempt.id, now);
      } else {
        tally[verdict] += 1;
      }
    }

    return stuck;
  }

  /** One attempt. A fault stays with this attempt, so the rest of the batch still runs. */
  private async reconcileAttempt(
    attempt: PaymentTransaction,
    now: number,
  ): Promise<AttemptVerdict> {
    try {
      if (!attempt.gatewayReference) {
        this.logger.error({ attemptId: attempt.id }, 'Online attempt has no payment reference');
        return 'failed';
      }

      const outcome = await this.gateway.queryCheckout(attempt.gatewayReference);

      if (outcome.kind === 'pending' && PaymentReconciliationSweeper.pastWindow(attempt, now)) {
        return await this.abandon(attempt);
      }

      const result = await this.checkout.settle(attempt, outcome);

      if (result === null) {
        return 'failed';
      }

      if (result !== SettleResults.Pending) {
        return 'settled';
      }

      // Completed at the provider yet still PENDING here: the capture could not be written (a
      // transaction id already on another row), and asking again will not change that.
      if (outcome.kind === 'completed') {
        return 'stuck';
      }

      this.reportUnreadable(attempt, outcome, now);
      return 'open';
    } catch (error) {
      this.logger.error(
        { err: error, attemptId: attempt.id },
        'Exception occurred in PaymentReconciliationSweeper while reconciling an attempt',
      );
      return 'failed';
    }
  }

  private static pastWindow(attempt: PaymentTransaction, now: number): boolean {
    return now - attempt.createdAt.getTime() > ABANDON_AFTER_MS;
  }

  /**
   * An `error` answer is never grounds to close an attempt, because it can hide a payment the
   * provider completed. Past the window it is surfaced every pass, with the id only, so a person
   * sees an attempt the provider cannot be read for. Younger ones are ordinary transient faults.
   */
  private reportUnreadable(
    attempt: PaymentTransaction,
    outcome: CheckoutOutcome,
    now: number,
  ): void {
    if (outcome.kind === 'error' && PaymentReconciliationSweeper.pastWindow(attempt, now)) {
      this.logger.error(
        { attemptId: attempt.id },
        'The payment provider could not say how an old attempt ended; keeping it for the next pass',
      );
    }
  }

  private async abandon(attempt: PaymentTransaction): Promise<AttemptVerdict> {
    const closed = await this.payments.closeAttempt(
      attempt.id,
      PaymentTransactionStatus.FAILED,
      hostedProfileOf(attempt.method).abandonedReason,
    );

    if (closed === null) {
      return 'failed';
    }

    this.logger.info({ attemptId: attempt.id, closed }, 'Online attempt abandoned after waiting');
    return 'settled';
  }

  /**
   * Ask again about attempts closed lately. A customer whose card was declined may go back to the
   * provider's page and pay with another one, on the same attempt, after we closed it. Only a completed
   * payment changes anything; it answers the ids the ledger could not capture, as above.
   */
  private async recheckClosed(
    method: HostedPaymentMethod,
    now: number,
    tally: SweepTally,
  ): Promise<string[]> {
    if (!HOSTED_PAYMENTS[method].paysAfterClosing) {
      return [];
    }

    const attempts = await this.recheckedAttempts.batch(
      now,
      (take) => this.payments.findClosedAttempts(method, new Date(now - CLOSED_WATCH_MS), take),
      (attempt) => attempt.id,
    );

    if (attempts === null) {
      this.logger.warn('Payment reconciliation could not read closed attempts; will retry');
      return [];
    }

    const stuck: string[] = [];

    for (const attempt of attempts) {
      const verdict = await this.recheckAttempt(attempt);

      if (verdict !== 'failed') {
        this.recheckedAttempts.add(attempt.id, now);
      }

      // Nearly all of them stay closed, so only the ones that changed are worth a count.
      if (verdict === 'open') {
        continue;
      }

      tally.examined += 1;

      if (verdict === 'stuck') {
        stuck.push(attempt.id);
      } else {
        tally[verdict] += 1;
      }
    }

    return stuck;
  }

  private async recheckAttempt(attempt: PaymentTransaction): Promise<AttemptVerdict> {
    try {
      if (!attempt.gatewayReference) {
        return 'open';
      }

      const outcome = await this.gateway.queryCheckout(attempt.gatewayReference);

      if (outcome.kind !== 'completed') {
        return 'open';
      }

      const result = await this.checkout.settle(attempt, outcome);

      if (result === null) {
        return 'failed';
      }

      return result === SettleResults.Paid || result === SettleResults.Refunded
        ? 'settled'
        : 'stuck';
    } catch (error) {
      this.logger.error(
        { err: error, attemptId: attempt.id },
        'Exception occurred in PaymentReconciliationSweeper while rechecking a closed attempt',
      );
      return 'failed';
    }
  }

  /** Ask how refunds the provider accepted, automatic and staff ones alike, are getting on. */
  private async followRefunds(
    method: HostedPaymentMethod,
    now: number,
    tally: SweepTally,
  ): Promise<void> {
    const refunds = await this.followedRefunds.batch(
      now,
      (take) => this.payments.findAcceptedRefunds(method, take),
      (refund) => refund.id,
    );

    if (refunds === null) {
      this.logger.warn('Payment reconciliation could not read accepted refunds; will retry');
      return;
    }

    for (const refund of refunds) {
      const verdict = await this.followRefund(refund);

      if (verdict !== 'finished') {
        this.followedRefunds.add(refund.id, now);
      }

      if (verdict !== 'waiting') {
        tally.examined += 1;
        tally[verdict === 'finished' ? 'refunded' : 'failed'] += 1;
      }
    }
  }

  /** One refund. An answer that decides nothing leaves it as it is. */
  private async followRefund(refund: PaymentTransaction): Promise<RefundVerdict> {
    try {
      if (refund.gatewayTransactionId === null) {
        return 'waiting';
      }

      const progress = await this.gateway.queryRefund(refund.gatewayTransactionId);

      switch (progress.kind) {
        case 'refunded':
          return await this.finishRefund(refund);
        case 'refused':
          return await this.turnDown(refund, progress.reason);
        default:
          return 'waiting';
      }
    } catch (error) {
      this.logger.error(
        { err: error, refundId: refund.id },
        'Exception occurred in PaymentReconciliationSweeper while following a refund',
      );
      return 'failed';
    }
  }

  /** Whether the order is now REFUNDED is worked out from the ledger, as things stand today. */
  private async finishRefund(refund: PaymentTransaction): Promise<RefundVerdict> {
    const completed = await this.payments.completeRefund(
      refund.id,
      refund.gatewayTransactionId,
      false,
    );

    if (completed === true) {
      await this.notifications.notifyRefunded(refund.id);
    }

    // `false` means another pass or a person finished it first, and told the customer.
    return typeof completed === 'boolean' ? 'finished' : 'failed';
  }

  private async turnDown(refund: PaymentTransaction, reason: string): Promise<RefundVerdict> {
    const marked = await this.payments.markRefundTurnedDown(refund.id, reason);
    this.logger.error(
      { refundId: refund.id, orderId: refund.orderId, reason, marked },
      'The payment provider turned down a refund it had accepted; a person has to settle it',
    );
    return 'failed';
  }

  /** Refund what orders are owed, setting aside charges whose refund just failed. */
  private async refundOwed(
    method: HostedPaymentMethod,
    now: number,
    tally: SweepTally,
  ): Promise<void> {
    const entries = await this.failedRefunds.batch(
      now,
      (take) => this.payments.findRefundsOwed(method, take),
      (entry) => entry.charge.id,
    );

    if (entries === null) {
      this.logger.warn('Payment reconciliation could not read refunds owed; will retry');
      return;
    }

    for (const entry of entries) {
      tally.examined += 1;

      if (await this.refund(entry, now)) {
        tally.refunded += 1;
      } else {
        tally.failed += 1;
      }
    }
  }

  private async refund(entry: RefundOwed, now: number): Promise<boolean> {
    try {
      if (await this.checkout.refundNow(entry)) {
        return true;
      }
    } catch (error) {
      this.logger.error(
        { err: error, orderId: entry.orderId },
        'Exception occurred in PaymentReconciliationSweeper while refunding',
      );
    }

    this.failedRefunds.add(entry.charge.id, now);
    return false;
  }

  /**
   * Surface what only a person can finish: attempts the provider completed that this pass could not
   * capture, and refunds left PENDING that nothing is following. Only ever read and logged, never
   * touched.
   */
  private async reportStuck(now: number, stuckAttemptIds: string[]): Promise<void> {
    if (stuckAttemptIds.length > 0) {
      this.logger.error(
        { count: stuckAttemptIds.length, attemptIds: stuckAttemptIds },
        'Online attempts completed at the payment provider are stuck pending and need a person to reconcile them',
      );
    }

    const claims = await this.payments.findStaleRefundClaims(
      stuckRefundCutoffs(now),
      PaymentConstants.ReconcileBatchSize,
    );

    if (claims === null) {
      this.logger.warn('Payment reconciliation could not read stuck refund claims; will retry');
      return;
    }

    if (claims.length > 0) {
      this.logger.error(
        { count: claims.length, claimIds: claims.map((claim) => claim.id) },
        'Online refund claims are stuck pending and need a person to reconcile them',
      );
    }
  }
}
