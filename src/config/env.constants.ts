/**
 * Message contract for environment-validation failures. These strings are the
 * first thing an operator sees when a deploy refuses to boot, so they are named
 * constants rather than inline literals.
 */
/** Fixed values the environment rules compare against. */
export const EnvConstants = {
  /** The only scheme a deployed public base URL may use: links in emails carry credentials. */
  HttpsScheme: 'https://',
  /** Origin the storefront's server-side fetches reach this API on, inside the same host. */
  LoopbackHttpOrigin: 'http://127.0.0.1',
  /** A Cloudflare account id. It becomes part of a host name, so nothing else may pass. */
  R2AccountIdPattern: /^[0-9a-f]{32}$/,
  /** Longest email address accepted (RFC 5321 limit). */
  EmailMaxLength: 320,
  /** Longest customer email SSLCommerz takes, so the fallback for it cannot be longer. */
  SslcommerzEmailMaxLength: 50,
  /** SSLCommerz's test host, where a test card pays for a real order. */
  SslcommerzSandboxHost: 'sandbox.sslcommerz.com',
  /**
   * Shape of BOOTSTRAP_SUPER_ADMIN_TOKEN: URL-safe so it survives the accept link's query string
   * unencoded, at least 32 characters so it cannot be guessed, and at most the 128 the accept
   * endpoint takes.
   */
  BootstrapTokenPattern: /^[A-Za-z0-9_-]{32,128}$/,
} as const;

export const EnvValidationMessages = {
  /** Raised when a deployed environment has no CORS allowlist configured. */
  CorsAllowlistEmpty: 'CORS_ALLOWED_ORIGINS must list the storefront and admin origins',
  /** Raised when a deployed environment would build email links over plain http. */
  PublicBaseUrlNotHttps: 'APP_PUBLIC_BASE_URL must begin with https:// in a deployed environment',
  /** Raised when a deployed environment selects a real email provider with no credentials. */
  EmailProviderNotConfigured:
    'EMAIL_FROM and the EMAIL_SMTP_* credentials are required when EMAIL_PROVIDER is not noop',
  /** Raised when a deployed environment selects a real SMS provider with no credentials. */
  SmsProviderNotConfigured: 'SMS_PROVIDER is set but SMS_API_URL and SMS_API_KEY are not.',
  /** Raised when a deployed environment with a real payment provider would build its callback URL over plain http. */
  ApiPublicBaseUrlNotHttps:
    'API_PUBLIC_BASE_URL must begin with https:// in a deployed environment',
  /**
   * Raised when a deployed environment with a real payment provider would reach the gateway over
   * plain http: every call carries the merchant's credentials.
   */
  PaymentApiUrlNotHttps: 'PAYMENT_API_URL must begin with https:// in a deployed environment',
  /** Raised when a deployed environment selects a real payment provider with no credentials. */
  PaymentProviderNotConfigured: 'PAYMENT_PROVIDER is set but its credentials are not.',
  /**
   * Raised when production would take test payments as real ones without PAYMENT_SANDBOX_ALLOWED.
   * Staging may use the sandbox.
   */
  SslcommerzSandboxInProduction:
    'PAYMENT_API_URL is the SSLCommerz sandbox, which must not be used in production',
  /** Raised when a shop open to search engines would still take test payments. */
  SslcommerzSandboxAfterLaunch:
    'PAYMENT_API_URL is the SSLCommerz sandbox, which must not be used once SEARCH_LISTING_ENABLED is true',
  /** Raised when a deployed environment sets only one of the two Supabase Storage keys. */
  SupabaseHalfConfigured:
    'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set together, or both left unset',
  /** Raised when a deployed environment selects a storage provider without all its settings. */
  StorageProviderNotConfigured: 'STORAGE_PROVIDER is set but its settings are not.',
  /** Raised when pictures would be served over plain http, which browsers block on an https page. */
  R2PublicBaseUrlNotHttps: 'R2_PUBLIC_BASE_URL must begin with https:// in a deployed environment',
  /** Raised when R2_ACCOUNT_ID is not the id Cloudflare shows, such as a whole address. */
  R2AccountIdMalformed: 'R2_ACCOUNT_ID must be the 32-character account id alone, not an address',
  /** Raised when only one of the two first-SUPER_ADMIN bootstrap keys is set. */
  BootstrapHalfConfigured:
    'BOOTSTRAP_SUPER_ADMIN_EMAIL and BOOTSTRAP_SUPER_ADMIN_TOKEN must be set together, or both left unset',
  /** Raised when the bootstrap token is too short, too long or not URL-safe. */
  BootstrapTokenMalformed:
    'BOOTSTRAP_SUPER_ADMIN_TOKEN must be 32 to 128 characters of A-Z, a-z, 0-9, "-" or "_"',
  /** Raised when Swagger is left enabled in production. Staging may enable it. */
  SwaggerEnabledInProduction: 'SWAGGER_ENABLED must be false in production',
} as const;

/**
 * Raised when a key required by a deployed environment is absent. Parameterised
 * by environment name because `staging` and `production` share the requirement
 * and the message must name whichever one is failing.
 */
export const requiredKeyMessage = (key: string, envName: string): string =>
  `${key} is required when NODE_ENV=${envName}`;
