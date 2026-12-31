import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ApplicationConstants } from '../../common/constants/app.constants';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { Money } from '../../common/money/money';
import { BangladeshPhone } from '../../common/phone/bangladesh-phone';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { AppConfigService, isSslcommerzSandbox } from '../../config';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentTransaction,
  PaymentTransactionStatus,
} from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import { NotificationService } from '../notification/notification.service';
import { announcementOf } from '../order/order-announcement';
import { FindGuestOrderDto } from '../order/dto/guest-order.dto';
import { OrderConstants, OrderMessages } from '../order/order.constants';
import { OrderRepository, OrderWithDetail } from '../order/order.repository';
import {
  CheckoutStartedDto,
  NotificationReceivedDto,
  PaymentMethodsDto,
} from './dto/hosted-checkout.dto';
import {
  CASH_PAYABLE_ONLINE,
  HOSTED_PAYMENTS,
  HostedPaymentMethod,
  hostedMethodFor,
  hostedProfileOf,
  isHostedMethod,
  isInAmountRange,
} from './hosted-payment';
import {
  PaymentOutcome,
  PaymentOutcomeWord,
  PaymentConstants,
  PaymentMessages,
  PaymentTokens,
  SettleResult,
  SettleResults,
} from './payment.constants';
import {
  ATTEMPT_LIMIT,
  ClosedAttemptStatus,
  PAYMENT_DUPLICATE,
  PaymentRepository,
  REFUND_CLAIMED,
  RefundOwed,
} from './payment.repository';
import { joinUrl } from './payment-url';
import { CheckoutOutcome, GatewayRefundResult, PaymentGateway } from './ports/payment-gateway.port';

/** What the callback tells the storefront: how the payment ended, and which order it was. */
export interface CallbackResult {
  outcome: PaymentOutcomeWord;
  /** Null when no attempt could be found for the payment id, so there is nothing to quote. */
  orderNumber: string | null;
}

type CompletedOutcome = Extract<CheckoutOutcome, { kind: 'completed' }>;

/** The order fields an online payment is checked against. */
type PayableOrder = Pick<
  OrderWithDetail,
  'id' | 'orderNumber' | 'status' | 'paymentMethod' | 'paymentStatus' | 'totalPoysha'
>;

/** The order fields a provider may ask for about the customer. */
type OrderRecipient = Pick<
  OrderWithDetail,
  'recipientName' | 'phone' | 'addressLine' | 'district' | 'postCode'
>;

/** Where an order placed to be paid online can be paid: its payment is what confirms it. */
const ONLINE_PAYABLE: readonly OrderStatus[] = [OrderStatus.PLACED];

/** Seconds an online attempt stays open: what the customer is told, and how far the hold moves. */
const ATTEMPT_WINDOW_SECONDS =
  PaymentConstants.AttemptWindowMinutes * PaymentConstants.SecondsPerMinute;

/**
 * Checkout on a payment provider's own page: starting a payment, settling what the provider says
 * happened, and giving back money an order could not keep.
 *
 * `settle` is the single path an outcome takes, whether the customer's browser brought it back
 * through the callback or the reconciliation sweep asked the provider. Every step is conditional in
 * the repository, so a replayed or concurrent outcome changes nothing the first one did not.
 */
@Injectable()
export class HostedCheckoutService {
  constructor(
    private readonly payments: PaymentRepository,
    private readonly orders: OrderRepository,
    @Inject(PaymentTokens.PaymentGateway) private readonly gateway: PaymentGateway,
    private readonly notifications: NotificationService,
    private readonly authService: AuthService,
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(HostedCheckoutService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The payment methods checkout may offer: cash on delivery always, the online one only when a
   * real gateway is configured. Offering it under the noop gateway would place orders that can
   * never be paid, because every start is refused with `OnlinePaymentUnavailable`.
   */
  availableMethods(): ServiceResponse<PaymentMethodsDto> {
    try {
      const online = this.configuredMethod();
      if (online === null) {
        return serviceOk({ methods: [PaymentMethod.CASH_ON_DELIVERY] });
      }

      const range = HOSTED_PAYMENTS[online].amountRange;
      return serviceOk({
        methods: [PaymentMethod.CASH_ON_DELIVERY, online],
        ...(range
          ? {
              onlineAmountRange: {
                minPoysha: Money.toJsonNumber(range.minPoysha),
                maxPoysha: Money.toJsonNumber(range.maxPoysha),
              },
            }
          : {}),
        ...(this.isTestMode(online) ? { testMode: true } : {}),
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in HostedCheckoutService.availableMethods',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Starts an online payment for the customer's own order (spec §4): resolves the caller as an
   * active user like every other order route, checks the order can still be paid and has not hit
   * its attempt cap, asks the provider for a hosted checkout, and opens the attempt with the stock
   * hold stretched to cover it. The response carries only where to go and for how long.
   *
   * A cash order may be paid this way too, until the rider sets out. Starting changes nothing about
   * it: it becomes an online order only when the money arrives.
   */
  async start(
    user: AuthenticatedUser,
    orderId: string,
  ): Promise<ServiceResponse<CheckoutStartedDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      return await this.startFound(
        await this.orders.findForUser(owner.data, orderId),
        user.email,
        // The same words the order routes use for the same resource.
        formatMessage(ErrorMessageTemplates.NotFound, OrderConstants.OrderResourceName),
      );
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in HostedCheckoutService.start',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Starts an online payment for an order placed without an account, under the same rules. */
  async startForGuest({
    orderNumber,
    phone,
  }: FindGuestOrderDto): Promise<ServiceResponse<CheckoutStartedDto>> {
    try {
      const order = await this.orders.findForGuest(
        { orderNumber },
        BangladeshPhone.normalize(phone),
      );

      return await this.startFound(
        order,
        order?.guestEmail ?? '',
        OrderMessages.GuestOrderNotFound,
      );
    } catch (error) {
      this.logger.error(
        { err: error, orderNumber },
        'Exception occurred in HostedCheckoutService.startForGuest',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Everything the browser callback does (spec §4): finds the attempt by the provider's payment id,
   * answers an attempt that is over from the ledger, otherwise asks the provider and settles. The query
   * string only picks the call: `status` of `success` executes the payment, anything else reads
   * it. The outcome always comes from the provider and the ledger.
   *
   * Never throws. An unknown id or a failed lookup is `failed` with no order. Once the attempt
   * is found, a fault decides nothing, so it reads `pending` and the sweep finishes the job.
   */
  async handleCallback(paymentId: string, status: string | undefined): Promise<CallbackResult> {
    try {
      const found = await this.payments.findAttemptWithOrderNumber(paymentId);

      if (!found) {
        return { outcome: PaymentOutcome.Failed, orderNumber: null };
      }

      return {
        outcome: await this.callbackOutcome(found.attempt, paymentId, status),
        orderNumber: found.orderNumber,
      };
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in HostedCheckoutService.handleCallback',
      );
      return { outcome: PaymentOutcome.Failed, orderNumber: null };
    }
  }

  /**
   * What a provider's server-to-server notification does: finds a payment whose customer never came
   * back, minutes before the sweep would. It says only which payment to ask about, and only once the
   * adapter has checked its signature.
   *
   * A fault of ours is a 503, so a provider that repeats a failed notification repeats this one. A
   * genuine one that changes nothing is a 200.
   */
  async handleNotification(
    notification: unknown,
  ): Promise<ServiceResponse<NotificationReceivedDto>> {
    try {
      const paymentId = this.gateway.paymentIdFromNotification(notification);

      if (paymentId === null) {
        return serviceFail(HttpStatus.BAD_REQUEST, PaymentMessages.NotificationRefused);
      }

      return (await this.settleNotified(paymentId))
        ? serviceOk({ received: true })
        : serviceFail(HttpStatus.SERVICE_UNAVAILABLE, PaymentMessages.Unavailable);
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in HostedCheckoutService.handleNotification',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Settles a notified payment when, and only when, the provider says it was paid. A failed try is
   * left open: the customer may still be on the provider's page, about to try another card, and the
   * return or the sweep closes it. False means a read or write of ours failed.
   */
  private async settleNotified(paymentId: string): Promise<boolean> {
    const attempt = await this.payments.findAttemptByPaymentId(paymentId);

    if (attempt === null) {
      return false;
    }

    if (attempt === undefined) {
      this.logger.warn({ paymentId }, 'A payment notification names a payment we never started');
      return true;
    }

    if (!this.mayStillBePaid(attempt)) {
      return true;
    }

    const outcome = await this.gateway.queryCheckout(paymentId);
    return outcome.kind !== 'completed' || (await this.settle(attempt, outcome, true)) !== null;
  }

  /**
   * Whether asking the provider about an attempt can still find money: one that is open, or one we
   * closed while the provider's page lets the customer try again. Never one another provider opened,
   * since the configured one cannot know it.
   */
  private mayStillBePaid(attempt: PaymentTransaction): boolean {
    if (attempt.method !== this.configuredMethod()) {
      return false;
    }

    return (
      attempt.status === PaymentTransactionStatus.PENDING ||
      (attempt.status !== PaymentTransactionStatus.CAPTURED &&
        hostedProfileOf(attempt.method).paysAfterClosing)
    );
  }

  /**
   * Settles a found attempt and words the result for the customer. A `pending` result is checked
   * against the ledger once more: a second, simultaneous callback finds the provider refusing to
   * execute a payment the first one already captured, and must still be told `paid`.
   *
   * Not for an attempt that was already closed: the ledger would say `failed` about a try the provider
   * has not decided, and the customer might pay again.
   */
  private async callbackOutcome(
    attempt: PaymentTransaction,
    paymentId: string,
    status: string | undefined,
  ): Promise<PaymentOutcomeWord> {
    try {
      if (!this.mayStillBePaid(attempt)) {
        return HostedCheckoutService.wordFor(await this.resultOf(attempt));
      }

      const wasOpen = attempt.status === PaymentTransactionStatus.PENDING;
      const outcome = await this.askGateway(paymentId, status);
      // The browser is waiting on this request: a refund is started, never awaited (M-8).
      const result = await this.settle(attempt, outcome, true);

      return HostedCheckoutService.wordFor(
        result === SettleResults.Pending && wasOpen ? await this.reread(attempt) : result,
      );
    } catch (error) {
      this.logger.error(
        { err: error, attemptId: attempt.id },
        'Exception occurred in HostedCheckoutService.handleCallback while settling',
      );
      return PaymentOutcome.Pending;
    }
  }

  /** Executes only when the browser says `success`; any other status just reads. */
  private askGateway(paymentId: string, status: string | undefined): Promise<CheckoutOutcome> {
    return status === PaymentConstants.CallbackSuccessStatus
      ? this.gateway.executeCheckout(paymentId)
      : this.gateway.queryCheckout(paymentId);
  }

  /** `refunded` is money given back, so the customer is told `failed`; a fault reads `pending`. */
  private static wordFor(result: SettleResult | null): PaymentOutcomeWord {
    if (result === null) {
      return PaymentOutcome.Pending;
    }

    return result === SettleResults.Refunded ? PaymentOutcome.Failed : result;
  }

  /**
   * Settles what the provider said about an attempt (spec §5) and answers how it ended. `null`
   * means nothing could be decided (a read or write failed), so the attempt is left for the sweep.
   *
   * `detachRefund` is for the browser callback: a capture the order cannot keep is still decided
   * here, but its refund runs after the answer instead of holding the redirect for up to three
   * provider calls. The claim-before-call refund (R9) and the sweep still see it through. The sweep
   * itself leaves it false and waits for the refund.
   */
  async settle(
    attempt: PaymentTransaction,
    outcome: CheckoutOutcome,
    detachRefund = false,
  ): Promise<SettleResult | null> {
    try {
      switch (outcome.kind) {
        case 'completed':
          return await this.settleCompleted(attempt, outcome, detachRefund);
        case 'failed':
        case 'expired':
          return await this.close(
            attempt,
            PaymentTransactionStatus.FAILED,
            outcome.reason,
            SettleResults.Failed,
          );
        case 'cancelled':
          return await this.close(
            attempt,
            PaymentTransactionStatus.CANCELLED,
            outcome.reason,
            SettleResults.Cancelled,
          );
        default:
          // `pending` and `error` decide nothing: the customer may still pay, or may have.
          return SettleResults.Pending;
      }
    } catch (error) {
      this.logger.error(
        { err: error, attemptId: attempt.id },
        'Exception occurred in HostedCheckoutService.settle',
      );
      return null;
    }
  }

  /**
   * How an attempt reads now, for a replayed callback or a settle someone else finished.
   *
   * A CAPTURED attempt reads as `paid` only while its order is a paid online order; otherwise the
   * money was, or is being, given back. With two captured attempts on one paid order, both read
   * as `paid`: the order is paid, and the second capture is refunded automatically.
   */
  async resultOf(attempt: PaymentTransaction): Promise<SettleResult | null> {
    try {
      switch (attempt.status) {
        case PaymentTransactionStatus.PENDING:
          return SettleResults.Pending;
        case PaymentTransactionStatus.FAILED:
          return SettleResults.Failed;
        case PaymentTransactionStatus.CANCELLED:
          return SettleResults.Cancelled;
        default:
          return await this.capturedResult(attempt.orderId);
      }
    } catch (error) {
      this.logger.error(
        { err: error, attemptId: attempt.id },
        'Exception occurred in HostedCheckoutService.resultOf',
      );
      return null;
    }
  }

  /**
   * Gives back what an order is owed from one captured online charge, by its transaction id. Shared
   * by settle and the reconciliation sweep, which pass the entry `PaymentRepository` computed.
   *
   * The refund is **claimed before the provider is called** (ruling R9): a PENDING refund row whose
   * unique reference names the charge, so only one pass, on any replica, can ever ask the provider
   * to refund it. A definitive refusal releases the claim for a later pass; an unknown outcome, or
   * a refund the provider made that could not be recorded, keeps it, because retrying could pay out
   * twice. So does a refund the provider only accepted, which the sweep then follows to its end.
   *
   * Never throws. `true` when nothing more is to be asked for: the refund is recorded as made, or as
   * accepted and followed. `false` means it is still owed, claimed elsewhere, or held for
   * reconciliation.
   */
  async refundNow(entry: RefundOwed): Promise<boolean> {
    const { orderId, charge } = entry;

    try {
      if (!charge.gatewayReference) {
        this.logger.error(
          { orderId, chargeId: charge.id },
          'Online charge has no payment reference to refund',
        );
        return false;
      }

      if (charge.method !== this.configuredMethod()) {
        this.logger.warn(
          { orderId, chargeId: charge.id },
          'Online charge was taken by a provider that is switched off; not refunded',
        );
        return false;
      }

      const claim = await this.payments.claimRefund(orderId, charge, entry.amountPoysha);

      if (claim === REFUND_CLAIMED) {
        return false;
      }

      if (claim === null) {
        this.logger.error(
          { orderId, chargeId: charge.id },
          'Automatic online refund could not be claimed',
        );
        return false;
      }

      const result = await this.gateway.refund({
        amountPoysha: entry.amountPoysha,
        originalReference: charge.gatewayReference,
        transactionId: charge.gatewayTransactionId,
      });

      return await this.finishRefund(entry, claim.id, result);
    } catch (error) {
      this.logger.error(
        { err: error, orderId, chargeId: charge.id },
        'Exception occurred in HostedCheckoutService.refundNow',
      );
      return false;
    }
  }

  /** The rest of a start, once its order was looked for among those the caller may pay. */
  private async startFound(
    order: OrderWithDetail | null | undefined,
    email: string,
    notFound: string,
  ): Promise<ServiceResponse<CheckoutStartedDto>> {
    if (order === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, PaymentMessages.Unavailable);
    }

    if (order === undefined) {
      return serviceFail(HttpStatus.NOT_FOUND, notFound);
    }

    return (
      HostedCheckoutService.stateRefusal(order) ??
      (await this.holdRefusal(order)) ??
      (await this.startPayable(order, email))
    );
  }

  /** The rest of a start, once the order itself may be paid: what the provider and the cap allow. */
  private async startPayable(
    order: PayableOrder & OrderRecipient,
    email: string,
  ): Promise<ServiceResponse<CheckoutStartedDto>> {
    const method = this.methodFor(order);

    if (method === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, PaymentMessages.OnlinePaymentUnavailable);
    }

    if (!isInAmountRange(method, order.totalPoysha)) {
      return serviceFail(HttpStatus.CONFLICT, PaymentMessages.AmountNotTakenOnline);
    }

    return (await this.capRefusal(order.id)) ?? (await this.open(order, method, email));
  }

  /** What an order is paid by online: its own method, or for a cash order whichever is on. */
  private methodFor({ paymentMethod }: PayableOrder): HostedPaymentMethod | null {
    const online = this.configuredMethod();
    return paymentMethod === PaymentMethod.CASH_ON_DELIVERY || paymentMethod === online
      ? online
      : null;
  }

  /**
   * Refuses an order whose stock is no longer held, since the reservation sweep may cancel it at any
   * moment. That sweep leaves an order being packed alone, so its hold does not matter.
   */
  private async holdRefusal(order: PayableOrder): Promise<ServiceResponse<never> | null> {
    if (order.status === OrderStatus.PICKING) {
      return null;
    }

    const held = await this.orders.holdActive(order.id);

    if (held === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, PaymentMessages.Unavailable);
    }

    return held ? null : serviceFail(HttpStatus.CONFLICT, PaymentMessages.PaymentWindowClosed);
  }

  /**
   * Refuses a start once the order opened its cap of attempts in the window (M-10). Counted before
   * the provider is called, since the call is what the cap protects; `createAttempt` checks again
   * under a lock so two starts racing past this read cannot both be recorded.
   */
  private async capRefusal(orderId: string): Promise<ServiceResponse<never> | null> {
    const opened = await this.payments.countRecentAttempts(orderId);

    if (opened === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, PaymentMessages.Unavailable);
    }

    return opened >= PaymentConstants.MaxAttemptsPerOrder
      ? serviceFail(HttpStatus.CONFLICT, PaymentMessages.TooManyAttempts)
      : null;
  }

  private static stateRefusal(order: PayableOrder): ServiceResponse<never> | null {
    const isCash = order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY;

    if (isCash && order.status === OrderStatus.DISPATCHED) {
      return serviceFail(HttpStatus.CONFLICT, PaymentMessages.RiderHasOrder);
    }

    const payableIn = isCash ? CASH_PAYABLE_ONLINE : ONLINE_PAYABLE;
    if (!payableIn.includes(order.status)) {
      return serviceFail(HttpStatus.CONFLICT, PaymentMessages.OrderNotPayable);
    }

    if (order.paymentStatus === PaymentStatus.PAID) {
      return serviceFail(HttpStatus.CONFLICT, PaymentMessages.AlreadyPaid);
    }

    return null;
  }

  /** Asks the provider for the checkout, then opens the attempt and stretches the hold together. */
  private async open(
    order: PayableOrder & OrderRecipient,
    method: HostedPaymentMethod,
    email: string,
  ): Promise<ServiceResponse<CheckoutStartedDto>> {
    const checkout = await this.gateway.createCheckout({
      amountPoysha: order.totalPoysha,
      orderNumber: order.orderNumber,
      callbackUrl: this.apiUrl(HOSTED_PAYMENTS[method].callbackRoute),
      notifyUrl: this.notifyUrl(method),
      // An opaque id the provider files the payment under. The order number, never a phone number.
      payerReference: order.orderNumber,
      customer: {
        name: order.recipientName,
        phone: order.phone,
        // Phone-only accounts carry `''`, so emptiness is what "no email" means.
        email: email || null,
        address: order.addressLine,
        city: order.district,
        postCode: order.postCode,
      },
    });

    if (!checkout.ok) {
      this.logger.warn(
        { orderId: order.id, failureReason: checkout.failureReason },
        'The payment provider did not create a checkout',
      );
      return serviceFail(HttpStatus.BAD_GATEWAY, PaymentMessages.GatewayUnavailable);
    }

    const holdUntil = new Date(
      Date.now() + ATTEMPT_WINDOW_SECONDS * PaymentConstants.MillisecondsPerSecond,
    );
    const attempt = await this.payments.createAttempt(
      {
        orderId: order.id,
        method,
        amountPoysha: order.totalPoysha,
        paymentId: checkout.paymentId,
      },
      holdUntil,
    );

    if (attempt === PAYMENT_DUPLICATE) {
      return serviceFail(HttpStatus.BAD_GATEWAY, PaymentMessages.GatewayUnavailable);
    }

    if (attempt === ATTEMPT_LIMIT) {
      return serviceFail(HttpStatus.CONFLICT, PaymentMessages.TooManyAttempts);
    }

    if (attempt === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, PaymentMessages.Unavailable);
    }

    return serviceOk({
      redirectUrl: checkout.redirectUrl,
      expiresInSeconds: ATTEMPT_WINDOW_SECONDS,
    });
  }

  /** Whether paying this way moves no real money, which checkout has to say. */
  private isTestMode(method: HostedPaymentMethod): boolean {
    return (
      method === PaymentMethod.SSLCOMMERZ &&
      isSslcommerzSandbox(this.config.get('PAYMENT_API_URL', { infer: true }))
    );
  }

  /** The online method the configured provider takes, or null when nothing online is on. */
  private configuredMethod(): HostedPaymentMethod | null {
    return hostedMethodFor(this.config.get('PAYMENT_PROVIDER', { infer: true }));
  }

  private notifyUrl(method: HostedPaymentMethod): string | null {
    const { notifyRoute } = HOSTED_PAYMENTS[method];
    return notifyRoute === null ? null : this.apiUrl(notifyRoute);
  }

  /**
   * One of our routes, as a provider reaches it: under the same `API_PREFIX`/`API_VERSION` global
   * prefix `main.ts` mounts, so a changed version never sends the provider to a 404. Trailing
   * slashes on the base are dropped, so no route lands on a `//` path.
   */
  private apiUrl(route: string): string {
    const prefix = this.config.get('API_PREFIX', { infer: true });
    const version = this.config.get('API_VERSION', { infer: true });

    return joinUrl(
      this.config.get('API_PUBLIC_BASE_URL', { infer: true }),
      `${prefix}/${version}/${route}`,
    );
  }

  /**
   * A completed payment confirms the order only when it is exactly what the attempt asked for.
   * Anything else was still money taken (ruling R19): it is captured at the amount the provider
   * reported, never confirms the order, and is refunded like any capture the order cannot keep.
   */
  private async settleCompleted(
    attempt: PaymentTransaction,
    outcome: CompletedOutcome,
    detachRefund: boolean,
  ): Promise<SettleResult | null> {
    const order = await this.orders.findById(attempt.orderId);

    if (!order) {
      return null;
    }

    if (!HostedCheckoutService.matches(attempt, order, outcome)) {
      this.logger.error(
        { attemptId: attempt.id, orderId: attempt.orderId, transactionId: outcome.transactionId },
        'The payment provider completed a payment that does not match its attempt',
      );
      return await this.captureMismatch(attempt, outcome, detachRefund);
    }

    const capture = await this.payments.captureAttempt(
      attempt.id,
      outcome.transactionId,
      outcome.risky === true,
    );

    if (capture === null) {
      return null;
    }

    switch (capture.kind) {
      case 'confirmed':
        await this.announce(capture.order);
        return SettleResults.Paid;
      case 'paid':
        // Already confirmed, so only the money is news.
        await this.notifications.notifyPaymentReceived(capture.order.id);
        return SettleResults.Paid;
      case 'refund-due':
        await this.giveBack(capture.orderId, detachRefund);
        return SettleResults.Refunded;
      default:
        return await this.reread(attempt);
    }
  }

  /**
   * Records a mismatched completion at what the provider took and gives that back straight away,
   * through the same claim-before-call refund the sweeper uses. Settled by someone else answers
   * what the attempt became; a failed write decides nothing and leaves it for the sweep.
   */
  private async captureMismatch(
    attempt: PaymentTransaction,
    outcome: CompletedOutcome,
    detachRefund: boolean,
  ): Promise<SettleResult | null> {
    const captured = await this.payments.captureMismatched(
      attempt.id,
      outcome.transactionId,
      outcome.amountPoysha,
      hostedProfileOf(attempt.method).mismatchReason,
    );

    if (captured === null) {
      return null;
    }

    if (!captured) {
      return await this.reread(attempt);
    }

    await this.giveBack(attempt.orderId, detachRefund);
    return SettleResults.Refunded;
  }

  /**
   * Refunds a capture the order could not keep, now or detached. Detached, the outcome is already
   * decided and committed, so nothing the refund does can change the answer; its own catch keeps a
   * fault from becoming an unhandled rejection. The claim it takes first (R9) keeps a sweep pass
   * running alongside from paying out twice, and a refund that never ran is still owed to the
   * sweep.
   */
  private async giveBack(orderId: string, detach: boolean): Promise<void> {
    if (!detach) {
      await this.refundCapture(orderId);
      return;
    }

    void this.refundCapture(orderId).catch((error: unknown) => {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in HostedCheckoutService while refunding after the callback',
      );
    });
  }

  private static matches(
    attempt: PaymentTransaction,
    order: PayableOrder,
    outcome: CompletedOutcome,
  ): boolean {
    return (
      outcome.amountPoysha === attempt.amountPoysha &&
      outcome.currency === ApplicationConstants.CurrencyCode &&
      outcome.orderNumber === order.orderNumber
    );
  }

  /** Closes a PENDING attempt; one someone else already settled answers what it became. */
  private async close(
    attempt: PaymentTransaction,
    status: ClosedAttemptStatus,
    reason: string,
    result: SettleResult,
  ): Promise<SettleResult | null> {
    const closed = await this.payments.closeAttempt(attempt.id, status, reason);

    if (closed === null) {
      return null;
    }

    if (!closed) {
      return await this.reread(attempt);
    }

    // Not for a payment the customer cancelled: they know, and may have meant to.
    if (status === PaymentTransactionStatus.FAILED) {
      await this.notifications.notifyPaymentFailed(attempt.orderId);
    }
    return result;
  }

  private async reread(attempt: PaymentTransaction): Promise<SettleResult | null> {
    if (!attempt.gatewayReference) {
      return null;
    }

    const current = await this.payments.findAttemptByPaymentId(attempt.gatewayReference);
    return current ? await this.resultOf(current) : null;
  }

  private async capturedResult(orderId: string): Promise<SettleResult | null> {
    const order = await this.orders.findById(orderId);

    if (!order) {
      return null;
    }

    const kept = isHostedMethod(order.paymentMethod) && order.paymentStatus === PaymentStatus.PAID;
    return kept ? SettleResults.Paid : SettleResults.Refunded;
  }

  /**
   * Refunds a capture the order could not take, straight away. The amount and whether it clears
   * the order come from the same owed rule the sweep uses. A failed read leaves it to the sweep.
   */
  private async refundCapture(orderId: string): Promise<void> {
    const method = this.configuredMethod();

    if (method === null) {
      return;
    }

    const entry = await this.payments.findRefundOwedForOrder(method, orderId);

    if (entry === undefined) {
      this.logger.info({ orderId }, 'Nothing left to refund on this online order');
      return;
    }

    if (entry !== null) {
      await this.refundNow(entry);
    }
  }

  /**
   * Settles a claim by what the provider answered. Only a definitive refusal gives the claim up.
   */
  private async finishRefund(
    entry: RefundOwed,
    claimId: string,
    result: GatewayRefundResult,
  ): Promise<boolean> {
    const context = { orderId: entry.orderId, chargeId: entry.charge.id };

    if (result.ok) {
      const recorded = result.pending
        ? await this.followLater(claimId, result.reference)
        : await this.payments.completeRefund(claimId, result.reference, entry.markRefunded);
      if (recorded !== true) {
        // The money went back, or will. The claim stays PENDING so no pass refunds this charge again.
        this.logger.error(
          { ...context, claimId, refundReference: result.reference },
          'Online refund succeeded but could not be recorded',
        );
        return false;
      }

      if (!result.pending) {
        await this.notifications.notifyRefunded(claimId);
      }
      return true;
    }

    if (result.ambiguous) {
      this.logger.error(
        { ...context, claimId, failureReason: result.failureReason },
        'Online refund outcome unknown; claim left for reconciliation',
      );
      return false;
    }

    const released = await this.payments.releaseRefundClaim(claimId);
    this.logger.error(
      { ...context, failureReason: result.failureReason, released },
      'Automatic online refund failed',
    );
    return false;
  }

  /** Without the provider's refund id there is nothing to ask about, so a person has to look. */
  private async followLater(claimId: string, reference: string | null): Promise<boolean | null> {
    return reference === null ? false : await this.payments.acceptRefund(claimId, reference);
  }

  /**
   * Sends the CONFIRMED message, built the way OrderService builds it. The capture has
   * committed, so a failure here is logged and never turns a paid order into an error.
   */
  private async announce(order: OrderWithDetail): Promise<void> {
    try {
      await this.notifications.notifyOrderStatus(OrderStatus.CONFIRMED, announcementOf(order));
    } catch (error) {
      this.logger.error(
        { err: error, orderId: order.id },
        'Online payment captured but could not be announced',
      );
    }
  }
}
