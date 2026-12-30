import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../../../config';
import { Money } from '../../../common/money/money';
import { PaymentMessages } from '../payment.constants';
import { stripTrailingSlashes } from '../payment-url';
import {
  CheckoutOutcome,
  GatewayCheckoutRequest,
  GatewayCheckoutResult,
  GatewayRefundRequest,
  GatewayRefundResult,
  GatewayResult,
  PaymentGateway,
  RefundProgress,
} from '../ports/payment-gateway.port';
import {
  GatewayBody,
  GatewayReply,
  chargeFailure,
  errorNameOf,
  fill,
  isRecord,
  readJsonObject,
  refundFailure,
  textOf,
} from './gateway-reply';
import { SslcommerzApi, SslcommerzFailure } from './sslcommerz.api';

const { Fields, MaxLength } = SslcommerzApi;

type FormFields = Record<string, string>;

interface SslcommerzReply extends GatewayReply {
  /** Every value the request carried, so that none of them is quoted back into a log. */
  readonly sent: readonly string[];
}

interface SslcommerzCredentials {
  readonly baseUrl: string;
  readonly storeId: string;
  readonly storePassword: string;
  /** Where receipts go for a customer who gave no email, or one too long to send. */
  readonly fallbackEmail: string;
}

/** How each closing status reads, worst first: one failed try decides over a cancelled one. */
const CLOSED_OUTCOMES = [
  { status: SslcommerzApi.ClosedStatus.Failed, kind: 'failed' },
  { status: SslcommerzApi.ClosedStatus.Cancelled, kind: 'cancelled' },
  { status: SslcommerzApi.ClosedStatus.Expired, kind: 'expired' },
] as const;

/** Letters and basic punctuation only, so remote text is inert in a log and in the ledger. */
const safeText = (value: string): string =>
  value
    .replace(SslcommerzApi.UnsafeTextCharacters, '')
    .trim()
    .slice(0, SslcommerzApi.MaxRemoteTextLength);

/** An amount field as text. SSLCommerz sends strings; a JSON number is read the same way. */
const amountOf = (body: GatewayBody, field: string): bigint | null => {
  const value = body[field];
  const text = typeof value === 'number' ? String(value) : textOf(body, field);
  return text === null ? null : Money.fromDecimalString(text.trim());
};

/** The body of a readable HTTP 200, or null. */
const okBody = (reply: GatewayReply | null): GatewayBody | null =>
  reply?.httpStatus === SslcommerzApi.HttpOk ? reply.body : null;

/** Whether remote text repeats a credential, a customer detail or anything else that was sent. */
const repeatsRequest = (text: string, sent: readonly string[]): boolean =>
  sent.some((value) => value.length >= SslcommerzApi.MinEchoLength && text.includes(value));

/** Why a reply was not usable: SSLCommerz's own words when it gave any that are safe to keep. */
const rejectionReason = (reply: SslcommerzReply | null, ...fields: string[]): string => {
  if (!reply) {
    return SslcommerzFailure.Unreachable;
  }
  const body = reply.body ?? {};
  const words = fields.map((field) => textOf(body, field) ?? '').find(safeText);
  if (!words) {
    return SslcommerzFailure.UnreadableAnswer;
  }
  return repeatsRequest(words, reply.sent)
    ? SslcommerzFailure.EchoedRequest
    : fill(SslcommerzFailure.RejectedTemplate, safeText(words));
};

const isPaid = (body: GatewayBody): boolean =>
  SslcommerzApi.PaidStatuses.includes(textOf(body, Fields.Status) ?? '');

/**
 * What the tries under one `tran_id` add up to when none of them was paid. Every try must have
 * ended in a word we know; no tries yet, or a word we do not know, is still open.
 */
const unpaidOutcome = (tries: readonly GatewayBody[]): CheckoutOutcome => {
  const statuses = tries.map((one) => textOf(one, Fields.Status));
  const allClosed = statuses.every((status) =>
    CLOSED_OUTCOMES.some((closed) => closed.status === status),
  );
  const ending = CLOSED_OUTCOMES.find((closed) => statuses.includes(closed.status));

  return allClosed && ending
    ? { kind: ending.kind, reason: fill(SslcommerzFailure.StatusTemplate, ending.status) }
    : { kind: 'pending' };
};

/** Whether the payment already has a refund under way, so that this one was not started. */
const isAnotherUnderWay = (body: GatewayBody): boolean =>
  textOf(body, Fields.ApiConnect) === SslcommerzApi.ApiConnected &&
  textOf(body, Fields.Status) === SslcommerzApi.RefundStatus.AnotherUnderWay &&
  Boolean(textOf(body, Fields.ErrorReason));

/** Whether a refund answer positively says no refund was started. Only then may it be retried. */
const isPositiveRefusal = (reply: GatewayReply): boolean => {
  const { body, httpStatus } = reply;
  if (!body || httpStatus >= SslcommerzApi.HttpServerErrorMin) {
    return false;
  }
  if (httpStatus >= SslcommerzApi.HttpClientErrorMin) {
    return true;
  }
  return (
    SslcommerzApi.ApiRefusals.includes(textOf(body, Fields.ApiConnect) ?? '') ||
    textOf(body, Fields.Status) === SslcommerzApi.RefundStatus.Refused ||
    isAnotherUnderWay(body)
  );
};

const localPhone = (phone: string): string =>
  phone.startsWith(SslcommerzApi.PhoneCountryPrefix)
    ? phone.slice(SslcommerzApi.PhoneCountryPrefix.length)
    : phone;

const signatureHash = (text: string): string =>
  createHash(SslcommerzApi.SignatureHash).update(text).digest('hex');

/** Compares in the same time wherever the two differ. */
const sameText = (left: string, right: string): boolean => {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/** `name=value` in name order, as SSLCommerz joins them. Nothing is escaped, on either side. */
const signedText = (fields: ReadonlyMap<string, string>): string =>
  [...fields]
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([name, value]) => `${name}=${value}`)
    .join('&');

/**
 * The fields the signature says it covers, or null when one of them is not plain text or the
 * `tran_id` is not among them. The sender picks the list and nothing in it is escaped, so without
 * that last rule a customer could move the `tran_id` of their own signed receipt into the field
 * before it and name any payment they like.
 */
const signedFields = (notification: GatewayBody): Map<string, string> | null => {
  const names = textOf(notification, Fields.SignedFieldNames)?.split(
    SslcommerzApi.SignedFieldSeparator,
  );
  if (!names?.includes(Fields.TransactionId)) {
    return null;
  }

  // A listed field that was not posted is signed as an empty one.
  const fields = names.map((name) => [name, notification[name] ?? ''] as const);
  return fields.every((field): field is readonly [string, string] => typeof field[1] === 'string')
    ? new Map(fields)
    : null;
};

const isHttpsUrl = (value: string): boolean =>
  URL.canParse(value) && new URL(value).protocol === SslcommerzApi.HttpsProtocol;

/**
 * SSLCommerz hosted checkout adapter, selected by `PAYMENT_PROVIDER=sslcommerz`.
 *
 * SSLCommerz has no payment id of its own to give us, so the attempt is keyed by a `tran_id` made
 * here. Whether it was paid is always asked, in two calls: the query by `tran_id` finds the
 * payment, and the validation call by its `val_id` proves it. The customer's browser and the IPN
 * only say which payment to ask about, so nothing else they post has to be trusted.
 *
 * Never throws: every fault becomes `{ ok: false }` or `{ kind: 'error' }`, and an `error` means
 * "decide nothing", because the customer may well have paid. The store password travels in the
 * **query string** of every call but the first, so no URL is ever logged, a thrown error is logged
 * by name, and redirects are refused rather than followed with the password in hand.
 */
export class SslcommerzPaymentGateway implements PaymentGateway {
  constructor(
    private readonly config: AppConfigService,
    private readonly logger: PinoLogger,
  ) {}

  /** SSLCommerz only takes money through a hosted checkout, so a one-call charge is refused. */
  charge(): Promise<GatewayResult> {
    return Promise.resolve(chargeFailure(PaymentMessages.MethodUnsupported));
  }

  async createCheckout(request: GatewayCheckoutRequest): Promise<GatewayCheckoutResult> {
    try {
      if (
        request.amountPoysha < SslcommerzApi.MinAmountPoysha ||
        request.amountPoysha > SslcommerzApi.MaxAmountPoysha
      ) {
        return { ok: false, failureReason: SslcommerzFailure.AmountOutOfRange };
      }

      const credentials = this.credentials();
      if (!credentials) {
        return { ok: false, failureReason: SslcommerzFailure.Unreachable };
      }

      const paymentId = SslcommerzPaymentGateway.newTransactionId(request.orderNumber);
      const reply = await this.post(
        credentials,
        SslcommerzPaymentGateway.checkoutFields(request, paymentId, credentials.fallbackEmail),
      );
      return this.toCheckoutResult(reply, paymentId);
    } catch (error) {
      this.logFault('createCheckout', error);
      return { ok: false, failureReason: SslcommerzFailure.Unreachable };
    }
  }

  /**
   * The customer is back from SSLCommerz's page. There is nothing to capture: the money moved, or
   * did not, on that page, so this asks exactly what {@link queryCheckout} asks.
   */
  executeCheckout(paymentId: string): Promise<CheckoutOutcome> {
    return this.outcomeOf('executeCheckout', paymentId);
  }

  /** Validating a payment marks it as seen at SSLCommerz. It moves no money. */
  queryCheckout(paymentId: string): Promise<CheckoutOutcome> {
    return this.outcomeOf('queryCheckout', paymentId);
  }

  /** The `tran_id` of an IPN signed with this store's password; null for anything else. */
  paymentIdFromNotification(notification: unknown): string | null {
    try {
      const credentials = this.credentials();
      if (!credentials || !isRecord(notification)) {
        return null;
      }

      const fields = signedFields(notification);
      const signature = textOf(notification, Fields.Signature);
      if (!fields || !signature) {
        return null;
      }

      // Set last, so a posted `store_passwd` can never stand in for the real one.
      fields.set(Fields.StorePassword, signatureHash(credentials.storePassword));
      return sameText(signatureHash(signedText(fields)), signature)
        ? textOf(notification, Fields.TransactionId)
        : null;
    } catch (error) {
      this.logFault('paymentIdFromNotification', error);
      return null;
    }
  }

  /**
   * Asks for a refund of a payment by its bank transaction id. `ok` with `pending` means the
   * request was **accepted**: the money goes back later, and the reference is what to ask about.
   * Sent once and never repeated here, although it is a GET.
   */
  async refund(request: GatewayRefundRequest): Promise<GatewayRefundResult> {
    try {
      if (!request.transactionId) {
        return refundFailure(SslcommerzFailure.MissingTransactionId, false);
      }
      const credentials = this.credentials();
      if (!credentials) {
        // Nothing was sent, so this is definitive.
        return refundFailure(SslcommerzFailure.Unreachable, false);
      }
      const reply = await this.get(credentials, SslcommerzApi.Paths.Transaction, {
        [Fields.BankTransactionId]: request.transactionId,
        [Fields.RefundAmount]: Money.toDecimalString(request.amountPoysha),
        [Fields.RefundRemarks]: SslcommerzApi.RefundRemarks,
        [Fields.RefundReference]: request.originalReference,
      });
      return this.toRefundResult(reply);
    } catch (error) {
      this.logFault('refund', error);
      // Unknown where it failed, so assume the request may have left.
      return refundFailure(SslcommerzFailure.Unreachable, true);
    }
  }

  /** Asks about a refund by its `refund_ref_id`, on the same address as the refund itself. */
  async queryRefund(reference: string): Promise<RefundProgress> {
    try {
      const credentials = this.credentials();
      if (!credentials) {
        return { kind: 'error', reason: SslcommerzFailure.Unreachable };
      }
      const reply = await this.get(credentials, SslcommerzApi.Paths.Transaction, {
        [Fields.RefundReferenceId]: reference,
      });
      return this.toRefundProgress(reply, reference);
    } catch (error) {
      this.logFault('queryRefund', error);
      return { kind: 'error', reason: SslcommerzFailure.Unreachable };
    }
  }

  private toCheckoutResult(
    reply: SslcommerzReply | null,
    paymentId: string,
  ): GatewayCheckoutResult {
    const body = okBody(reply);
    const redirectUrl = body && textOf(body, Fields.GatewayPageUrl);
    if (
      body &&
      redirectUrl &&
      textOf(body, Fields.Status) === SslcommerzApi.CreateSuccess &&
      isHttpsUrl(redirectUrl)
    ) {
      return { ok: true, paymentId, redirectUrl };
    }

    const failureReason = rejectionReason(reply, Fields.FailedReason);
    this.logRejection('createCheckout', reply, failureReason);
    return { ok: false, failureReason };
  }

  /**
   * Fail-safe in the other direction from checkout: definitive only on a positive refusal. A word
   * we do not know leaves the outcome open, so a claim is never released on a guess.
   */
  private toRefundResult(reply: SslcommerzReply | null): GatewayRefundResult {
    const body = okBody(reply);
    const reference = body && textOf(body, Fields.RefundReferenceId);
    if (
      body &&
      reference &&
      textOf(body, Fields.ApiConnect) === SslcommerzApi.ApiConnected &&
      textOf(body, Fields.Status) === SslcommerzApi.RefundStatus.Accepted
    ) {
      return { ok: true, reference, pending: true, failureReason: null, ambiguous: false };
    }

    const failureReason = rejectionReason(
      reply,
      Fields.ErrorReason,
      Fields.Status,
      Fields.ApiConnect,
    );
    this.logRejection('refund', reply, failureReason);
    return refundFailure(failureReason, reply === null || !isPositiveRefusal(reply));
  }

  /** Only an answer that names this refund, in a word we know, says anything about it. */
  private toRefundProgress(reply: SslcommerzReply | null, reference: string): RefundProgress {
    const body = okBody(reply);
    const isAnswer =
      body !== null &&
      textOf(body, Fields.ApiConnect) === SslcommerzApi.ApiConnected &&
      textOf(body, Fields.RefundReferenceId) === reference;

    switch (isAnswer ? textOf(body, Fields.Status) : null) {
      case SslcommerzApi.RefundProgress.Refunded:
        return { kind: 'refunded' };
      case SslcommerzApi.RefundProgress.Processing:
        return { kind: 'pending' };
      case SslcommerzApi.RefundProgress.Cancelled:
        return { kind: 'refused', reason: SslcommerzFailure.RefundCancelled };
      default: {
        const reason = rejectionReason(reply, Fields.ErrorReason, Fields.Status, Fields.ApiConnect);
        this.logRejection('queryRefund', reply, reason);
        return { kind: 'error', reason };
      }
    }
  }

  private async outcomeOf(operation: string, paymentId: string): Promise<CheckoutOutcome> {
    try {
      const credentials = this.credentials();
      if (!credentials) {
        return { kind: 'error', reason: SslcommerzFailure.Unreachable };
      }

      const reply = await this.get(credentials, SslcommerzApi.Paths.Transaction, {
        [Fields.TransactionId]: paymentId,
      });
      const tries = SslcommerzPaymentGateway.triesIn(okBody(reply));
      if (!tries) {
        const reason = rejectionReason(reply, Fields.ApiConnect);
        this.logRejection(operation, reply, reason);
        return { kind: 'error', reason };
      }

      const paid = tries.filter(isPaid);
      if (paid.length > 1) {
        // One is settled. The others are money the ledger cannot see, so a person must.
        this.logger.error(
          { paymentId, count: paid.length },
          'SSLCommerz reports more than one paid try for one payment',
        );
      }
      return paid.length === 0
        ? unpaidOutcome(tries)
        : await this.validated(credentials, paymentId, paid[0]);
    } catch (error) {
      this.logFault(operation, error);
      return { kind: 'error', reason: SslcommerzFailure.Unreachable };
    }
  }

  /** The tries SSLCommerz knows under one `tran_id`, or null when it did not answer the question. */
  private static triesIn(body: GatewayBody | null): GatewayBody[] | null {
    if (!body || textOf(body, Fields.ApiConnect) !== SslcommerzApi.ApiConnected) {
      return null;
    }
    const elements = body[Fields.Elements];
    return Array.isArray(elements) && elements.every(isRecord) ? elements : null;
  }

  /** Proves a paid try by its validation id. Only this call's own answer is read from here on. */
  private async validated(
    credentials: SslcommerzCredentials,
    paymentId: string,
    paid: GatewayBody,
  ): Promise<CheckoutOutcome> {
    const validationId = textOf(paid, Fields.ValidationId);
    if (!validationId) {
      return { kind: 'error', reason: SslcommerzFailure.IncompleteCompletion };
    }

    const reply = await this.get(credentials, SslcommerzApi.Paths.Validate, {
      [Fields.ValidationId]: validationId,
    });
    const body = okBody(reply);
    if (!body || !isPaid(body)) {
      const reason = rejectionReason(reply, Fields.Status);
      this.logRejection('validate', reply, reason);
      return { kind: 'error', reason };
    }

    return this.completed(body, paymentId);
  }

  private completed(body: GatewayBody, paymentId: string): CheckoutOutcome {
    const transactionId = textOf(body, Fields.BankTransactionId);
    const currency = textOf(body, Fields.CurrencyType);
    const orderNumber = textOf(body, Fields.OrderNumber);
    const amountPoysha = amountOf(body, Fields.Amount);

    if (
      textOf(body, Fields.TransactionId) !== paymentId ||
      !transactionId ||
      !currency ||
      !orderNumber ||
      !amountPoysha
    ) {
      this.logger.error({ paymentId }, 'SSLCommerz validated a payment without usable details');
      return { kind: 'error', reason: SslcommerzFailure.IncompleteCompletion };
    }

    const risky = String(body[Fields.RiskLevel]) === SslcommerzApi.RiskyLevel;
    if (risky) {
      this.logger.warn({ paymentId, orderNumber }, 'SSLCommerz marked a payment as risky');
    }

    return { kind: 'completed', transactionId, amountPoysha, currency, orderNumber, risky };
  }

  /** The order number, for a person reading the merchant panel, and enough chance to be unique. */
  private static newTransactionId(orderNumber: string): string {
    const suffix = `-${randomBytes(SslcommerzApi.TransactionIdRandomBytes).toString('hex')}`;
    return orderNumber.slice(0, MaxLength.TransactionId - suffix.length) + suffix;
  }

  /**
   * Only what SSLCommerz makes mandatory about the customer. The three return addresses are one:
   * how a payment ended is asked, never read from which address the browser came back to.
   */
  private static checkoutFields(
    request: GatewayCheckoutRequest,
    paymentId: string,
    fallbackEmail: string,
  ): FormFields {
    const { customer } = request;
    const email =
      customer.email && customer.email.length <= MaxLength.Email ? customer.email : fallbackEmail;

    return {
      [Fields.TotalAmount]: Money.toDecimalString(request.amountPoysha),
      [Fields.Currency]: SslcommerzApi.Currency,
      [Fields.TransactionId]: paymentId,
      [Fields.SuccessUrl]: request.callbackUrl,
      [Fields.FailUrl]: request.callbackUrl,
      [Fields.CancelUrl]: request.callbackUrl,
      ...(request.notifyUrl ? { [Fields.NotifyUrl]: request.notifyUrl } : {}),
      [Fields.EmiOption]: SslcommerzApi.EmiOff,
      [Fields.CustomerName]: customer.name.slice(0, MaxLength.Name),
      [Fields.CustomerEmail]: email,
      [Fields.CustomerPhone]: localPhone(customer.phone).slice(0, MaxLength.Phone),
      [Fields.CustomerAddress]: customer.address.slice(0, MaxLength.Address),
      [Fields.CustomerCity]: customer.city.slice(0, MaxLength.City),
      ...(customer.postCode
        ? { [Fields.CustomerPostCode]: customer.postCode.slice(0, MaxLength.PostCode) }
        : {}),
      [Fields.CustomerCountry]: SslcommerzApi.Country,
      [Fields.ShippingMethod]: SslcommerzApi.ShippingMethod,
      [Fields.ItemCount]: SslcommerzApi.ItemCount,
      [Fields.ProductName]: SslcommerzApi.ProductName,
      [Fields.ProductCategory]: SslcommerzApi.ProductCategory,
      [Fields.ProductProfile]: SslcommerzApi.ProductProfile,
      [Fields.OrderNumber]: request.orderNumber,
    };
  }

  /** The one call whose credentials go in the body. */
  private post(
    credentials: SslcommerzCredentials,
    fields: FormFields,
  ): Promise<SslcommerzReply | null> {
    const form = { ...SslcommerzPaymentGateway.login(credentials), ...fields };
    return this.send(new URL(credentials.baseUrl + SslcommerzApi.Paths.Create), form, {
      method: 'POST',
      headers: { 'Content-Type': SslcommerzApi.FormMediaType },
      body: new URLSearchParams(form),
    });
  }

  private get(
    credentials: SslcommerzCredentials,
    path: string,
    fields: FormFields,
  ): Promise<SslcommerzReply | null> {
    const query = {
      ...fields,
      ...SslcommerzPaymentGateway.login(credentials),
      [Fields.Version]: SslcommerzApi.Version,
      [Fields.Format]: SslcommerzApi.Format,
    };
    const url = new URL(credentials.baseUrl + path);
    url.search = new URLSearchParams(query).toString();
    return this.send(url, query, { method: 'GET' });
  }

  /** One request. `null` means no readable HTTP answer came back; it is already logged. */
  private async send(
    url: URL,
    fields: FormFields,
    init: RequestInit,
  ): Promise<SslcommerzReply | null> {
    try {
      const response = await fetch(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(SslcommerzApi.RequestTimeoutMs),
      });
      return {
        httpStatus: response.status,
        body: await readJsonObject(response),
        sent: Object.values(fields),
      };
    } catch (error) {
      this.logFault('send', error);
      return null;
    }
  }

  private static login(credentials: SslcommerzCredentials): FormFields {
    return {
      [Fields.StoreId]: credentials.storeId,
      [Fields.StorePassword]: credentials.storePassword,
    };
  }

  private credentials(): SslcommerzCredentials | null {
    const baseUrl = this.config.get('PAYMENT_API_URL', { infer: true });
    const storeId = this.config.get('PAYMENT_STORE_ID', { infer: true });
    const storePassword = this.config.get('PAYMENT_STORE_PASSWORD', { infer: true });
    const fallbackEmail = this.config.get('PAYMENT_FALLBACK_EMAIL', { infer: true });
    if (!baseUrl || !storeId || !storePassword || !fallbackEmail) {
      this.logger.error('SSLCommerz is not configured; request not sent');
      return null;
    }
    return { baseUrl: stripTrailingSlashes(baseUrl), storeId, storePassword, fallbackEmail };
  }

  private logRejection(operation: string, reply: GatewayReply | null, reason: string): void {
    // `reason` is one of our own sentences, with at most a few inert remote words in it.
    this.logger.warn(
      { operation, httpStatus: reply?.httpStatus ?? null, reason },
      'SSLCommerz did not accept a request',
    );
  }

  private logFault(operation: string, error: unknown): void {
    this.logger.error(
      { operation, errorName: errorNameOf(error) },
      'Exception occurred in SslcommerzPaymentGateway',
    );
  }
}
