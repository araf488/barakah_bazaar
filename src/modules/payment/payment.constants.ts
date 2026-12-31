/** DI tokens for the ports this module resolves at runtime. */
export const PaymentTokens = {
  /** The online gateway. Cash is not a gateway and never goes through it. */
  PaymentGateway: 'PAYMENT_GATEWAY',
} as const;

export const PaymentConstants = {
  RouteBase: 'payments',
  AdminRouteBase: 'admin/payments',
  DefaultPageSize: 20,
  MaxPageSize: 100,
  /** Longest gateway failure text kept, so a response body cannot land in the column. */
  MaxFailureLength: 500,
  /** How long an online attempt may stay open before the customer must start a new one. */
  AttemptWindowMinutes: 15,
  /**
   * Most online attempts one order may open within {@link AttemptCapWindowHours}. Every start calls
   * the provider's create API, so a scripted client could otherwise burn the merchant's quota.
   */
  MaxAttemptsPerOrder: 5,
  /** Rolling window, in hours on the database clock, over which the attempt cap counts. */
  AttemptCapWindowHours: 24,
  /** Unit conversions for the attempt window. */
  SecondsPerMinute: 60,
  MillisecondsPerSecond: 1_000,
  /** How often the reconciliation sweep runs. */
  ReconcileIntervalMinutes: 5,
  /** An attempt must be this old before the sweep asks the provider about it. */
  ReconcileAfterMinutes: 2,
  /** Most attempts one sweep looks at. */
  ReconcileBatchSize: 50,
  /** An attempt the provider never settled is abandoned after this long. */
  AbandonAfterHours: 24,
  /** Unit conversions for the windows counted in hours and days. */
  MinutesPerHour: 60,
  HoursPerDay: 24,
  /**
   * A refund that failed is left out of the sweep's batch for this long, so charges the provider
   * keeps refusing cannot fill the oldest-first batch and starve the ones behind them.
   */
  RefundRetryCooldownMinutes: 30,
  /**
   * An attempt the provider left undecided (still pending, or unreadable) is left out of the
   * sweep's batch for this long, so a pile of abandoned checkouts cannot fill the oldest-first
   * batch and starve the attempts behind them. Kept short, and above the sweep interval so it skips
   * a tick: a customer who pays after the first look must still be found while the hold is open.
   */
  ReconcileRetryCooldownMinutes: 10,
  /**
   * How long after an attempt closed the sweep still asks whether it was paid after all, for a
   * provider whose page lets the customer try again. The payment notification finds most of these
   * within seconds; this is for the ones it missed.
   */
  ClosedAttemptWatchHours: 24,
  /** How long the sweep waits before it asks about the same closed attempt again. */
  ClosedAttemptRecheckMinutes: 30,
  /** How long the sweep waits before it asks again about a refund the provider is working on. */
  RefundFollowUpMinutes: 60,
  /**
   * A refund the provider accepted and has still not finished after this long needs a person. Banks
   * take up to ten working days to return a card payment.
   */
  RefundOverdueDays: 14,
  /** Longest a call to bKash may take before it is abandoned. */
  BkashRequestTimeoutMs: 15_000,
  /** A cached bKash token is refreshed this many seconds before it expires. */
  BkashTokenRefreshMarginSeconds: 300,
  /**
   * Route, under the admin base, where a SUPER_ADMIN settles a stuck automatic refund claim.
   * `:id` is the claim's ledger row.
   */
  RefundClaimResolveRoute: 'refund-claims/:id/resolve',
  /**
   * Longest refund transaction id a person may record against a claim; real ones are far shorter.
   */
  MaxRefundTransactionIdLength: 64,
  /** Storefront path the callback redirects the customer to with the outcome. */
  ResultPath: 'checkout/payment-result',
  /** Route, under the API prefix, that starts an online payment. `:id` is the order. */
  StartRoute: 'orders/:id/payments',
  /** The same for an order placed without an account. The body says which, and proves it. */
  GuestStartRoute: 'guest-orders/payments',
  /** Route, under the API prefix, bKash sends the customer's browser back to. */
  BkashCallbackRoute: 'payments/bkash/callback',
  /** Public route, under the API prefix, listing the payment methods checkout may offer. */
  MethodsRoute: 'payments/methods',
  /** Longest payment id a callback accepts; every provider's are far shorter. */
  MaxCallbackPaymentIdLength: 64,
  /** The only callback `status` that makes the callback ask bKash to execute the payment. */
  CallbackSuccessStatus: 'success',
  /** Storefront redirect query parameter naming the order. */
  ResultOrderParam: 'order',
  /** Storefront redirect query parameter naming how the payment ended. */
  ResultOutcomeParam: 'outcome',
  /** Route, under the API prefix, SSLCommerz sends the customer's browser back to. */
  SslcommerzCallbackRoute: 'payments/sslcommerz/callback',
  /** Route, under the API prefix, SSLCommerz's own server posts its payment notification (IPN) to. */
  SslcommerzNotifyRoute: 'payments/sslcommerz/ipn',
  /**
   * Prefix of an automatic refund row's `gateway_reference`, followed by the charge's transaction
   * id. It ties each refund to its charge, and the unique index makes a second refund row for the
   * same charge impossible.
   */
  AutoRefundReferencePrefix: 'refund:',
} as const;

/**
 * What a person found in the provider's merchant portal for a stuck refund claim: it was refunded,
 * or it was not (ruling R18).
 */
export const RefundClaimOutcomes = {
  Refunded: 'refunded',
  NotRefunded: 'not-refunded',
} as const;

export type RefundClaimOutcome = (typeof RefundClaimOutcomes)[keyof typeof RefundClaimOutcomes];

/** The outcome word the callback puts in the storefront redirect. */
export const PaymentOutcome = {
  Paid: 'paid',
  Failed: 'failed',
  Cancelled: 'cancelled',
  Pending: 'pending',
} as const;

/** One of the words the callback puts in the storefront redirect. */
export type PaymentOutcomeWord = (typeof PaymentOutcome)[keyof typeof PaymentOutcome];

/**
 * How settling a provider's outcome ended. The first four are the redirect words; `refunded` means
 * the money was captured but the order could not keep it, so the customer is told `failed`.
 */
export const SettleResults = {
  ...PaymentOutcome,
  Refunded: 'refunded',
} as const;

export type SettleResult = (typeof SettleResults)[keyof typeof SettleResults];

/**
 * What the API answers. No provider is named, since one set of words serves them all. The storefront
 * matches fragments of these (`web/apps/storefront/lib/payments/errors.ts`), so the two change
 * together.
 */
export const PaymentMessages = {
  /** The order named does not exist, or the caller may not see it. */
  OrderNotFound: 'Order not found.',
  /** Cash was recorded against an order that is not collecting cash. */
  NotCashOnDelivery: 'This order is not paid by cash on delivery.',
  /** Cash was recorded before the order reached the customer. */
  NotDeliverable: 'Cash can only be collected on an order that is out for delivery or delivered.',
  /** A second capture on an order that is already settled. */
  AlreadyPaid: 'This order has already been paid.',
  /** A refund was asked for on an order that never took any money. */
  NothingToRefund: 'This order has no captured payment to refund.',
  /**
   * Returned (502) for a staff refund of money the configured provider did not take, which it cannot
   * give back.
   */
  RefundProviderOff:
    "The provider that took this payment is switched off. Refund it in that provider's merchant portal.",
  /** The refund asked for is larger than what is left. */
  RefundExceedsCaptured: 'A refund cannot exceed the amount captured.',
  /** Returned (409) for an approval on an order whose payment is not waiting for one. */
  PaymentNotHeld: 'The payment for this order is not waiting for approval. Reload the order.',
  /** The amount offered does not match what the order says it costs. */
  AmountMismatch: 'The amount does not match the order total.',
  /** The database could not be read or written. */
  Unavailable: 'Could not process the payment. Please try again.',
  /** No adapter is configured for the order's payment method. */
  MethodUnsupported: 'This payment method is not available yet.',
  /** An online payment was started on an order that is cancelled or already settled. */
  OrderNotPayable: 'This order can no longer be paid.',
  /** Returned (409) when an online payment is started on a cash order the rider has already taken. */
  RiderHasOrder: 'The rider is already on the way with this order. Please pay in cash.',
  /** Returned (409) when the order is too small or too large for the configured provider. */
  AmountNotTakenOnline: 'Online payment does not take an order of this amount.',
  /** An online payment was started after the order's payment window ended. */
  PaymentWindowClosed: 'The time to pay for this order has passed.',
  /** The order's method is not the one the configured provider takes, so it cannot be offered. */
  OnlinePaymentUnavailable: 'Online payment is not available right now.',
  /**
   * Returned (409) when an order already opened `MaxAttemptsPerOrder` online attempts within
   * the cap window, so no further one is started.
   */
  TooManyAttempts:
    'This order has reached its limit of online payment attempts. Try again later, or switch it to cash on delivery.',
  /** The provider refused or failed to create the payment. */
  GatewayUnavailable: 'The online payment could not be started. Please try again.',
  /** Returned (400) for a payment notification the configured provider did not sign. */
  NotificationRefused: 'This payment notification could not be verified.',
  /** Returned (404) for a resolve on an id that is not an automatic online refund claim. */
  RefundClaimNotFound: 'Refund claim not found.',
  /** Returned (409) for a resolve on a claim that is no longer PENDING. */
  RefundClaimAlreadyResolved: 'This refund claim has already been resolved.',
  /** Returned (409) for a resolve on a refund the provider accepted and is still working on. */
  RefundClaimInProgress:
    'The payment provider is still working on this refund. It is finished automatically.',
  /**
   * Returned (409) when the refund transaction id given is already recorded on another ledger row.
   */
  RefundTransactionIdRecorded: 'That refund transaction ID is already recorded.',
  /** Returned (400) for a refund transaction id on a claim resolved as not refunded. */
  RefundTransactionIdNotApplicable:
    'A refund transaction ID can only be given when the refund was made.',
} as const;
