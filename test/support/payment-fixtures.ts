import {
  CheckoutOutcome,
  GatewayChargeRequest,
  GatewayCheckoutRequest,
  GatewayCheckoutResult,
  GatewayRefundRequest,
  GatewayRefundResult,
  GatewayResult,
  PaymentGateway,
  RefundProgress,
} from '../../src/modules/payment/ports/payment-gateway.port';

/** The currency bKash reports on a completed payment. */
export const BKASH_CURRENCY = 'BDT';

/** What a checkout the fake never heard of reads as: bKash has not decided. */
const UNSCRIPTED_QUERY: CheckoutOutcome = { kind: 'pending' };

/** What an execute the test did not script reads as: a fault, which decides nothing. */
const UNSCRIPTED_EXECUTE: CheckoutOutcome = { kind: 'error', reason: 'execute was not scripted' };

/** The refund answer unless a test scripts another. */
const refundAccepted = (reference: string): GatewayRefundResult => ({
  ok: true,
  reference,
  pending: false,
  failureReason: null,
  ambiguous: false,
});

/** A refusal bKash states outright, so the claim is released and the refund can be retried. */
export const refundRefused = (failureReason: string): GatewayRefundResult => ({
  ok: false,
  reference: null,
  pending: false,
  failureReason,
  ambiguous: false,
});

/** What SSLCommerz answers: the refund is accepted, and the money goes back later. */
export const refundPending = (reference: string): GatewayRefundResult => ({
  ...refundAccepted(reference),
  pending: true,
});

/** What bKash answers once a payment really completed. */
export const completedOutcome = (
  transactionId: string,
  amountPoysha: bigint,
  orderNumber: string,
  currency: string = BKASH_CURRENCY,
): CheckoutOutcome => ({ kind: 'completed', transactionId, amountPoysha, currency, orderNumber });

/**
 * A scriptable stand-in for the bKash adapter, bound with
 * `overrideProvider(PaymentTokens.PaymentGateway)`. No network, no credentials.
 *
 * Every call is recorded, so a test can say what bKash was and was not asked. Answers are set
 * per `paymentID`: an unscripted execute reads as a fault and an unscripted query as `pending`,
 * so a settlement can never happen by accident.
 */
export class FakeBkashGateway implements PaymentGateway {
  readonly createCalls: GatewayCheckoutRequest[] = [];
  readonly executeCalls: string[] = [];
  readonly queryCalls: string[] = [];
  readonly refundCalls: GatewayRefundRequest[] = [];
  readonly refundQueryCalls: string[] = [];

  private readonly executeAnswers = new Map<string, CheckoutOutcome>();
  private readonly queryAnswers = new Map<string, CheckoutOutcome>();
  private readonly refundAnswers: GatewayRefundResult[] = [];
  private readonly refundProgress = new Map<string, RefundProgress>();
  private readonly createAnswers: GatewayCheckoutResult[] = [];
  private heldRefund: Promise<void> | null = null;
  private releaseHeld: () => void = () => undefined;
  private readNotification: (notification: unknown) => string | null = () => null;
  private issued = 0;

  /** Clears every recorded call and every scripted answer. Call between tests. */
  reset(): void {
    this.createCalls.length = 0;
    this.executeCalls.length = 0;
    this.queryCalls.length = 0;
    this.refundCalls.length = 0;
    this.refundQueryCalls.length = 0;
    this.executeAnswers.clear();
    this.queryAnswers.clear();
    this.refundAnswers.length = 0;
    this.refundProgress.clear();
    this.createAnswers.length = 0;
    // A refund a failed test left waiting finishes now, rather than dangling into the next test.
    this.releaseHeld();
    this.heldRefund = null;
    this.issued = 0;
  }

  /**
   * The next `refund` call is recorded at once but answers only when the returned function is
   * called, so a test can look at what happened while bKash is still working on it.
   */
  holdNextRefund(): () => void {
    let release: () => void = () => undefined;
    this.heldRefund = new Promise((resolve) => {
      release = resolve;
    });
    this.releaseHeld = release;
    return () => release();
  }

  /** The next `createCheckout` answers this, once. Later ones issue a fresh `PAYID-n`. */
  nextCreate(result: GatewayCheckoutResult): void {
    this.createAnswers.push(result);
  }

  /** What `executeCheckout` answers for this payment, every time it is asked. */
  scriptExecute(paymentId: string, outcome: CheckoutOutcome): void {
    this.executeAnswers.set(paymentId, outcome);
  }

  /** What `queryCheckout` answers for this payment, every time it is asked. */
  scriptQuery(paymentId: string, outcome: CheckoutOutcome): void {
    this.queryAnswers.set(paymentId, outcome);
  }

  /** The next `refund` answers this, once. Later ones are accepted with `REFUND-n`. */
  nextRefund(result: GatewayRefundResult): void {
    this.refundAnswers.push(result);
  }

  /** What `queryRefund` answers about this refund, every time it is asked. */
  scriptRefundProgress(reference: string, progress: RefundProgress): void {
    this.refundProgress.set(reference, progress);
  }

  /** How a notification is read, kept across `reset`. Without one, none is recognised. */
  readNotificationsWith(read: (notification: unknown) => string | null): void {
    this.readNotification = read;
  }

  paymentIdFromNotification(notification: unknown): string | null {
    return this.readNotification(notification);
  }

  /** The `paymentID` of the checkout created most recently. Throws when there was none. */
  latestPaymentId(): string {
    if (this.issued === 0) {
      throw new Error('No checkout was created');
    }

    return `PAYID-${this.issued}`;
  }

  createCheckout(request: GatewayCheckoutRequest): Promise<GatewayCheckoutResult> {
    this.createCalls.push(request);
    const scripted = this.createAnswers.shift();

    if (scripted) {
      return Promise.resolve(scripted);
    }

    this.issued += 1;
    const paymentId = `PAYID-${this.issued}`;
    return Promise.resolve({
      ok: true,
      paymentId,
      redirectUrl: `https://pay.bkash.example/checkout/${paymentId}`,
    });
  }

  executeCheckout(paymentId: string): Promise<CheckoutOutcome> {
    this.executeCalls.push(paymentId);
    return Promise.resolve(this.executeAnswers.get(paymentId) ?? UNSCRIPTED_EXECUTE);
  }

  queryCheckout(paymentId: string): Promise<CheckoutOutcome> {
    this.queryCalls.push(paymentId);
    return Promise.resolve(this.queryAnswers.get(paymentId) ?? UNSCRIPTED_QUERY);
  }

  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    this.refundCalls.push(request);
    const answer =
      this.refundAnswers.shift() ?? refundAccepted(`REFUND-${this.refundCalls.length}`);
    const held = this.heldRefund;
    this.heldRefund = null;

    if (held) {
      await held;
    }

    return answer;
  }

  queryRefund(reference: string): Promise<RefundProgress> {
    this.refundQueryCalls.push(reference);
    return Promise.resolve(this.refundProgress.get(reference) ?? { kind: 'pending' });
  }

  /** The card-style charge is not part of bKash Tokenized Checkout; any call is a test bug. */
  charge(_request: GatewayChargeRequest): Promise<GatewayResult> {
    return Promise.reject(new Error('charge is not used by bKash Tokenized Checkout'));
  }
}
