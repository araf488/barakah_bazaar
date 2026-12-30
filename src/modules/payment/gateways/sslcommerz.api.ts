/**
 * SSLCommerz v4 wire contract.
 *
 * Hosts, paths, request fields and the validation answer were read from SSLCommerz's own sample
 * code (github.com/sslcommerz: NodeJS, Python, Laravel, Java, WooCommerce) on 2026-12-29, and all
 * of it, the transaction query, the refund and the IPN included, was checked against the sandbox on
 * 2026-12-30. One word of the refund query, `cancelled`, is still **UNVERIFIED**: the sandbox turned no
 * accepted refund down. The README lists what else was not seen. A wrong name is corrected here and
 * nowhere else.
 */
export const SslcommerzApi = {
  /** Appended to `PAYMENT_API_URL`, which is the host alone. */
  Paths: {
    Create: '/gwprocess/v4/api.php',
    Validate: '/validator/api/validationserverAPI.php',
    /** One path for the transaction query, the refund and the refund query; the fields decide. */
    Transaction: '/validator/api/merchantTransIDvalidationAPI.php',
  },
  Fields: {
    StoreId: 'store_id',
    StorePassword: 'store_passwd',
    Version: 'v',
    Format: 'format',
    // Create
    TotalAmount: 'total_amount',
    Currency: 'currency',
    TransactionId: 'tran_id',
    SuccessUrl: 'success_url',
    FailUrl: 'fail_url',
    CancelUrl: 'cancel_url',
    /** Where SSLCommerz's server posts the instant payment notification (IPN). */
    NotifyUrl: 'ipn_url',
    EmiOption: 'emi_option',
    CustomerName: 'cus_name',
    CustomerEmail: 'cus_email',
    CustomerPhone: 'cus_phone',
    CustomerAddress: 'cus_add1',
    CustomerCity: 'cus_city',
    CustomerPostCode: 'cus_postcode',
    CustomerCountry: 'cus_country',
    ShippingMethod: 'shipping_method',
    ItemCount: 'num_of_item',
    ProductName: 'product_name',
    ProductCategory: 'product_category',
    ProductProfile: 'product_profile',
    /** Free text SSLCommerz echoes back. Carries the order number. */
    OrderNumber: 'value_a',
    FailedReason: 'failedreason',
    GatewayPageUrl: 'GatewayPageURL',
    // Query and validation
    ApiConnect: 'APIConnect',
    Elements: 'element',
    Status: 'status',
    ValidationId: 'val_id',
    Amount: 'amount',
    /** The currency the payment was asked for in. `amount` is always BDT. */
    CurrencyType: 'currency_type',
    BankTransactionId: 'bank_tran_id',
    RiskLevel: 'risk_level',
    // Refund
    RefundAmount: 'refund_amount',
    RefundRemarks: 'refund_remarks',
    RefundReference: 'refe_id',
    RefundReferenceId: 'refund_ref_id',
    ErrorReason: 'errorReason',
    // IPN
    /** Comma-separated names of the posted fields the signature covers. */
    SignedFieldNames: 'verify_key',
    Signature: 'verify_sign',
  },
  /**
   * How the IPN is signed. SSLCommerz's choice, not ours, and the one all its samples check. It only
   * keeps strangers from making us ask about payments: what happened is never read from the IPN.
   */
  SignatureHash: 'md5',
  SignedFieldSeparator: ',',
  Version: '1',
  Format: 'json',
  Currency: 'BDT',
  /** `status` of a checkout that was created. */
  CreateSuccess: 'SUCCESS',
  /** `APIConnect` when the call itself was accepted. */
  ApiConnected: 'DONE',
  /** `APIConnect` words that say the call was turned away before anything was done. */
  ApiRefusals: ['INVALID_REQUEST', 'FAILED', 'INACTIVE'] as readonly string[],
  /** `status` of a payment that went through: not yet validated by us, and already validated. */
  PaidStatuses: ['VALID', 'VALIDATED'] as readonly string[],
  /** `status` words that end a payment without money moving. */
  ClosedStatus: {
    Failed: 'FAILED',
    Cancelled: 'CANCELLED',
    Expired: 'EXPIRED',
  },
  RefundStatus: {
    /** The refund request was accepted. The money goes back later. */
    Accepted: 'success',
    Refused: 'failed',
    /**
     * With an `errorReason`: this payment has another refund under way, so nothing new was started.
     * The `refund_ref_id` beside it is that other refund's.
     */
    AnotherUnderWay: 'processing',
  },
  /** `status` words of the refund query, asked about a refund that was accepted. */
  RefundProgress: {
    Refunded: 'refunded',
    Processing: 'processing',
    Cancelled: 'cancelled',
  },
  /** `risk_level` SSLCommerz gives a payment it thinks a person should look at. */
  RiskyLevel: '1',
  /** Instalments are not offered. */
  EmiOff: '0',
  Country: 'Bangladesh',
  /** The shop delivers itself, and `NO` keeps the recipient's address out of the shipping fields. */
  ShippingMethod: 'NO',
  ItemCount: '1',
  /** What SSLCommerz is told was bought. Never the basket: it does not need to know. */
  ProductName: 'Grocery order',
  ProductCategory: 'Grocery',
  ProductProfile: 'physical-goods',
  RefundRemarks: 'Order could not accept the payment',
  /** Longest value SSLCommerz takes in each field. */
  MaxLength: {
    TransactionId: 30,
    Name: 50,
    Email: 50,
    Address: 50,
    City: 50,
    PostCode: 30,
    Phone: 20,
  },
  /** Dropped from an E.164 number: SSLCommerz's samples all use the local `01XXXXXXXXX` form. */
  PhoneCountryPrefix: '+88',
  /** Random bytes ending a `tran_id`; written as hex, so twice as many characters. */
  TransactionIdRandomBytes: 5,
  /** The smallest and largest payment SSLCommerz takes: 10.00 and 500,000.00 BDT. */
  MinAmountPoysha: 1_000n,
  MaxAmountPoysha: 50_000_000n,
  /** Longest one call may take before it is abandoned. */
  RequestTimeoutMs: 15_000,
  HttpOk: 200,
  /** A 4xx means the request itself was turned away; from 500 up it may have been acted on. */
  HttpClientErrorMin: 400,
  HttpServerErrorMin: 500,
  HttpsProtocol: 'https:',
  FormMediaType: 'application/x-www-form-urlencoded',
  /** Shortest sent value looked for in remote text. Shorter ones, `BDT` or `1`, are no secret. */
  MinEchoLength: 4,
  /** Longest remote text kept in a failure reason or a log line. */
  MaxRemoteTextLength: 80,
  /** Remote text keeps only these, so no card, phone or account number can come through. */
  UnsafeTextCharacters: /[^A-Za-z _.,-]/g,
} as const;

/** Failure text handed back to callers and the ledger. Never carries a credential or a raw body. */
export const SslcommerzFailure = {
  Unreachable: 'SSLCommerz could not be reached.',
  UnreadableAnswer: 'SSLCommerz sent an unreadable answer.',
  /** Said instead of SSLCommerz's own words when those repeat something that was sent. */
  EchoedRequest: 'SSLCommerz refused the request and quoted it back.',
  /** `{0}` is SSLCommerz's own word or reason, reduced to letters and basic punctuation. */
  RejectedTemplate: 'SSLCommerz answered: {0}',
  /** `{0}` is one of the `SslcommerzApi.ClosedStatus` words. */
  StatusTemplate: 'SSLCommerz reported the payment as {0}.',
  IncompleteCompletion: 'SSLCommerz completed the payment without usable details.',
  AmountOutOfRange: 'SSLCommerz takes payments from 10 to 500,000 taka.',
  RefundCancelled: 'SSLCommerz cancelled the refund after accepting it.',
  MissingTransactionId: 'There is no SSLCommerz bank transaction id to refund.',
} as const;
