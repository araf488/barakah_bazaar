import { z } from 'zod';
import { EnvConstants, EnvValidationMessages, requiredKeyMessage } from './env.constants';

/**
 * Environment contract for the API. Parsed once at boot; a failure here stops
 * the process rather than letting a half-configured app serve traffic.
 *
 * Optional values are genuinely optional: the app boots without Supabase or
 * Redis configured and reports the affected subsystem as degraded on /health,
 * so a fresh clone runs before anyone has a Supabase project.
 */

/** `.env` files carry empty strings for "unset"; treat those as absent. */
const emptyToUndefined = (raw: unknown): unknown => {
  if (raw === null || typeof raw !== 'object') {
    return raw;
  }
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).map(([key, value]) => [
      key,
      value === '' ? undefined : value,
    ]),
  );
};

const boolFlag = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((value) => value === 'true');

const baseEnvSchema = z.object({
  // ── Application ───────────────────────────────────────────────────────────
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  API_PREFIX: z.string().min(1).default('api'),
  API_VERSION: z.string().min(1).default('v1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Comma-separated. Empty means no cross-origin browser call is allowed. */
  CORS_ALLOWED_ORIGINS: z.string().default(''),
  SWAGGER_ENABLED: boolFlag('false'),

  // ── Database ──────────────────────────────────────────────────────────────
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),

  // ── Product pictures ──────────────────────────────────────────────────────
  // Defaults to noop, which refuses uploads; the shop serves without it.
  STORAGE_PROVIDER: z.enum(['noop', 'supabase', 'r2']).default('noop'),
  R2_ACCOUNT_ID: z
    .string()
    .regex(EnvConstants.R2AccountIdPattern, EnvValidationMessages.R2AccountIdMalformed)
    .optional(),
  R2_BUCKET: z.string().min(1).optional(),
  /** An R2 API token's S3 credentials, limited to the one bucket. Server-side only. */
  R2_ACCESS_KEY_ID: z.string().min(1).optional(),
  R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  /** The domain connected to the bucket, which pictures are served from. */
  R2_PUBLIC_BASE_URL: z.url().optional(),

  // ── Supabase (Storage only) ───────────────────────────────────────────────
  // No auth keys: this API issues its own tokens and reads roles from its own tables. What
  // remains is the storage client, which needs a project and the service-role key to sign
  // uploads.
  SUPABASE_URL: z.url().optional(),
  /** Server-side only. Bypasses RLS — never expose to any client bundle. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

  // ── Redis / BullMQ ────────────────────────────────────────────────────────
  QUEUE_ENABLED: boolFlag('false'),
  REDIS_HOST: z.string().min(1).default('localhost'),
  REDIS_PORT: z.coerce.number().int().positive().max(65535).default(6379),
  REDIS_PASSWORD: z.string().min(1).optional(),
  REDIS_TLS: boolFlag('false'),
  /**
   * Caches `SessionRepository.findByIdWithUser`, the one database read `SessionService.validate`
   * runs on every authenticated request. Off by default, same shape as QUEUE_ENABLED: local
   * development and CI need no Redis. Revocation is never left to the TTL alone — see
   * `SessionCachePort`.
   */
  SESSION_CACHE_ENABLED: boolFlag('false'),

  // ── Email sender ──────────────────────────────────────────────────────────
  // Defaults to noop, which logs the recipient and reports success. While it is noop the
  // staff-invitation endpoint returns the raw token in its response so the flow can be
  // completed in development; with a real provider it never leaves the email.
  EMAIL_PROVIDER: z.enum(['noop', 'resend', 'smtp']).default('noop'),
  EMAIL_FROM: z.string().min(1).optional(),
  /** Display name beside EMAIL_FROM. Without it a relay shows the bare address. */
  EMAIL_FROM_NAME: z.string().min(1).default('Barakah Bazaar'),
  EMAIL_SMTP_HOST: z.string().min(1).optional(),
  EMAIL_SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
  EMAIL_SMTP_USER: z.string().min(1).optional(),
  EMAIL_SMTP_PASSWORD: z.string().min(1).optional(),
  /** Implicit TLS on connect (port 465). Leave false for STARTTLS on 587. */
  EMAIL_SMTP_SECURE: boolFlag('false'),
  /** How long an emailed verification credential stays valid. */
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().max(168).default(24),
  /**
   * How long an emailed password-reset credential stays valid. An hour, not the verification's
   * day: a leaked reset credential is account takeover. Capped at a day so one mistyped value
   * cannot leave such a credential live for a week.
   */
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().max(1440).default(60),

  // ── First SUPER_ADMIN bootstrap ───────────────────────────────────────────
  // Recovery for a deployment with no staff member able to sign in. Set both and restart: at
  // start-up the API opens a SUPER_ADMIN invitation for the address whose token is this value,
  // to be taken up at /admin/accept-invitation?token=<value>. Nothing is emailed or logged, so it
  // works with EMAIL_PROVIDER=noop. Remove both once the account exists. See StaffBootstrapService.
  BOOTSTRAP_SUPER_ADMIN_EMAIL: z.email().max(EnvConstants.EmailMaxLength).optional(),
  BOOTSTRAP_SUPER_ADMIN_TOKEN: z
    .string()
    .regex(EnvConstants.BootstrapTokenPattern, EnvValidationMessages.BootstrapTokenMalformed)
    .optional(),

  // ── Payment gateway ───────────────────────────────────────────────────────
  // Defaults to noop, which REFUSES every charge. Cash on delivery is unaffected: it never
  // goes through a gateway. See gateways/noop-payment.gateway.ts for why money fails closed
  // where SMS fails open.
  PAYMENT_PROVIDER: z.enum(['noop', 'bkash', 'sslcommerz']).default('noop'),
  /** SSLCommerz: the host alone. bKash: the base URL with its version segment. */
  PAYMENT_API_URL: z.url().optional(),
  /**
   * Lets production run on the SSLCommerz sandbox, to try paying on the live site before launch.
   * Off by default, and refused beside SEARCH_LISTING_ENABLED: a launched shop takes real money.
   */
  PAYMENT_SANDBOX_ALLOWED: boolFlag('false'),
  /** SSLCommerz store id and store password. Not the merchant panel's sign-in. */
  PAYMENT_STORE_ID: z.string().min(1).optional(),
  PAYMENT_STORE_PASSWORD: z.string().min(1).optional(),
  /**
   * The shop's own address, given to SSLCommerz for a customer who has no email. SSLCommerz makes
   * one mandatory and sends the payment receipt to it.
   */
  PAYMENT_FALLBACK_EMAIL: z.email().max(EnvConstants.SslcommerzEmailMaxLength).optional(),
  /** bKash app key and app secret. */
  PAYMENT_APP_KEY: z.string().min(1).optional(),
  PAYMENT_APP_SECRET: z.string().min(1).optional(),
  /** bKash merchant username, sent as a header on the token grant. */
  PAYMENT_USERNAME: z.string().min(1).optional(),
  /** bKash merchant password, sent as a header on the token grant. */
  PAYMENT_PASSWORD: z.string().min(1).optional(),

  // ── SMS gateway ───────────────────────────────────────────────────────────
  SMS_PROVIDER: z.enum(['noop', 'alpha-sms', 'ssl-wireless']).default('noop'),
  SMS_API_URL: z.url().optional(),
  SMS_API_KEY: z.string().min(1).optional(),
  SMS_SENDER_ID: z.string().min(1).optional(),

  // ── Geocoding (map search on the address form) ────────────────────────────
  // Defaults to Photon: free, keyless, and the only provider tested against real
  // Dhaka addresses. `noop` disables map search entirely, which is what the test
  // suite uses so it never calls a third party.
  GEOCODING_PROVIDER: z.enum(['noop', 'photon', 'geoapify']).default('photon'),
  PHOTON_API_URL: z.url().default('https://photon.komoot.io'),
  GEOAPIFY_API_URL: z.url().default('https://api.geoapify.com'),
  GEOAPIFY_API_KEY: z.string().min(1).optional(),
  /** Requests per minute, per IP, allowed against the outbound geocoding proxies. */
  GEOCODING_RATE_LIMIT: z.coerce.number().int().positive().default(30),

  // ── Identity ──────────────────────────────────────────────────────────────
  /** HS256 signing secret. Absent, a random one is generated per boot with a warning. */
  JWT_SECRET: z.string().min(32).optional(),
  JWT_ISSUER: z.string().min(1).default('barakah-bazaar-api'),
  JWT_AUDIENCE: z.string().min(1).default('barakah-bazaar'),
  /** base64, 32 bytes. Encrypts TOTP secrets at rest. */
  TOTP_ENCRYPTION_KEY: z.string().min(1).optional(),
  SCRYPT_COST_LOG2: z.coerce.number().int().min(12).max(20).default(15),
  SCRYPT_BLOCK_SIZE: z.coerce.number().int().min(1).max(32).default(8),
  SCRYPT_PARALLELISM: z.coerce.number().int().min(1).max(16).default(3),
  /** Requests per minute, per caller IP, allowed against login, MFA verification and refresh. */
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  /**
   * Requests per minute, per submitted account (email), allowed against the same routes —
   * bounds a distributed attempt against one account spread across many IPs, which
   * AUTH_RATE_LIMIT alone cannot see since it counts each IP separately.
   */
  AUTH_ACCOUNT_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  /**
   * Requests per minute, per submitted phone number, against all four `/auth/phone` routes —
   * bounds code guessing and SMS spend against one number from many IPs.
   */
  AUTH_PHONE_RATE_LIMIT: z.coerce.number().int().positive().default(5),
  /**
   * Look-ups per minute, per submitted phone number, of an order placed without an account: room
   * to reload the tracking page, too slow to try order numbers against somebody's phone number.
   */
  ORDER_LOOKUP_RATE_LIMIT: z.coerce.number().int().positive().default(15),
  /** Seconds a number must wait before another code (verification or sign-in) may be sent to it. */
  PHONE_CODE_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(60),
  /**
   * Codes one number may be sent per rolling 24 hours, counting verification and sign-in codes
   * together across both code tables.
   */
  PHONE_CODE_DAILY_LIMIT_PER_NUMBER: z.coerce.number().int().positive().default(5),
  /**
   * Verification codes one signed-in account may request per rolling 24 hours, whatever numbers
   * they go to. Stops one account spending the whole SMS_DAILY_LIMIT on strangers' numbers.
   */
  PHONE_CODE_DAILY_LIMIT_PER_ACCOUNT: z.coerce.number().int().positive().default(5),
  /** Total SMS the app may send per day, across all numbers — a ceiling on SMS spend. */
  SMS_DAILY_LIMIT: z.coerce.number().int().positive().default(500),
  AUTH_SETTINGS_CACHE_SECONDS: z.coerce.number().int().min(0).default(60),
  SESSION_TOUCH_INTERVAL_MINUTES: z.coerce.number().int().min(0).default(5),
  /** Base for verification and reset links. NEVER derived from the request Host header. */
  APP_PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),
  /**
   * Public origin of THIS API, used to build the URL a payment gateway sends the customer's
   * browser back to. NEVER derived from the request Host header. Must be https in a deployed
   * environment, but only once a real PAYMENT_PROVIDER is selected.
   */
  API_PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),

  // ── API rate limiting ─────────────────────────────────────────────────────
  /**
   * Requests per minute, per caller, per endpoint, allowed against any state-changing
   * method — POST, PATCH, PUT, DELETE. Reads are deliberately unlimited here: a storefront
   * browses far faster than it writes, and the abuse worth stopping at the app layer (order
   * spam, review flooding, repeated credential changes) is all writes. An endpoint needing a
   * tighter bound names its own bucket instead; the `auth-ip`/`auth-account` pair already does.
   */
  WRITE_RATE_LIMIT: z.coerce.number().int().positive().default(60),
  /**
   * Requests per minute, per caller IP, allowed against each payment callback (what brings a
   * customer's browser back from paying) and the SSLCommerz IPN. Looser than AUTH_RATE_LIMIT on
   * purpose: many mobile subscribers share one carrier NAT address, a throttled callback is a
   * customer who paid looking at an error, and a forged one is harmless because an unknown payment
   * id never reaches the provider.
   */
  PAYMENT_CALLBACK_RATE_LIMIT: z.coerce.number().int().positive().default(60),
  /**
   * Reverse-proxy hops in front of this process (load balancer, ingress). 0 — the default —
   * leaves Express's `trust proxy` off, so `req.ip` is the socket peer. Behind N proxies set N,
   * or every per-IP bucket counts the proxy's address and all callers share one limit. Never
   * set it higher than the real hop count: each extra hop lets a client forge its IP with
   * X-Forwarded-For.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

  // ── Web surfaces (storefront + admin SPA) ────────────────────────────────
  /**
   * Mounts the built storefront (Next.js) and admin SPA in this process. Off by default, so
   * the unit and e2e suites and `npm run start:dev` run the API alone, exactly as before. The
   * Docker image turns it on; startup then fails if either build output is missing.
   */
  WEB_ENABLED: boolFlag('false'),
  /**
   * Base URL the storefront's server-side fetches use to reach this API. Absent, it is
   * derived from PORT as `http://127.0.0.1:${PORT}/${API_PREFIX}/${API_VERSION}`.
   */
  WEB_INTERNAL_API_BASE_URL: z.url().optional(),
  /**
   * Lets search engines list the shop. Off by default, so a shop that is live but not launched
   * stays out of search results. Only production is ever listed, whatever this says elsewhere.
   */
  SEARCH_LISTING_ENABLED: boolFlag('false'),
});

type BaseEnv = z.infer<typeof baseEnvSchema>;

/** The validated environment, with derived defaults resolved. */
export type Env = Omit<BaseEnv, 'WEB_INTERNAL_API_BASE_URL'> & {
  WEB_INTERNAL_API_BASE_URL: string;
};

/**
 * Environments that serve real traffic. Staging is included because QA and the
 * client hit it, so it gets production-grade configuration checks.
 */
const DEPLOYED_ENVS = ['staging', 'production'] as const satisfies readonly BaseEnv['NODE_ENV'][];

/** Values that must be present before the app may serve traffic in any deployed environment. */
const DEPLOYED_ENV_REQUIRED_KEYS = [
  'DATABASE_URL',
  // Absent, the app boots with a per-process random signing key: every restart, and every
  // instance behind a load balancer, invalidates tokens the others issued.
  'JWT_SECRET',
  // Absent, TOTP secrets cannot be decrypted, so no staff member with MFA enrolled can sign in.
  'TOTP_ENCRYPTION_KEY',
] as const satisfies readonly (keyof BaseEnv)[];

/** Required once a real email provider is selected; the noop default needs none of them. */
const EMAIL_PROVIDER_REQUIRED_KEYS = [
  'EMAIL_FROM',
  'EMAIL_SMTP_HOST',
  'EMAIL_SMTP_USER',
  'EMAIL_SMTP_PASSWORD',
] as const satisfies readonly (keyof BaseEnv)[];

/** Required once a real SMS provider is selected; the noop default needs neither. */
const SMS_PROVIDER_REQUIRED_KEYS = [
  'SMS_API_URL',
  'SMS_API_KEY',
] as const satisfies readonly (keyof BaseEnv)[];

/** What each payment provider needs before it can take a payment; the noop default needs nothing. */
const PAYMENT_PROVIDER_REQUIRED_KEYS = {
  noop: [],
  bkash: [
    'PAYMENT_API_URL',
    'PAYMENT_APP_KEY',
    'PAYMENT_APP_SECRET',
    'PAYMENT_USERNAME',
    'PAYMENT_PASSWORD',
  ],
  sslcommerz: [
    'PAYMENT_API_URL',
    'PAYMENT_STORE_ID',
    'PAYMENT_STORE_PASSWORD',
    'PAYMENT_FALLBACK_EMAIL',
  ],
} as const satisfies Record<BaseEnv['PAYMENT_PROVIDER'], readonly (keyof BaseEnv)[]>;

const STORAGE_PROVIDER_REQUIRED_KEYS = {
  noop: [],
  supabase: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
  r2: [
    'R2_ACCOUNT_ID',
    'R2_BUCKET',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_PUBLIC_BASE_URL',
  ],
} as const satisfies Record<BaseEnv['STORAGE_PROVIDER'], readonly (keyof BaseEnv)[]>;

const isDeployedEnv = (nodeEnv: BaseEnv['NODE_ENV']): boolean =>
  (DEPLOYED_ENVS as readonly string[]).includes(nodeEnv);

const addIssue = (ctx: z.RefinementCtx, path: keyof BaseEnv, message: string): void => {
  ctx.addIssue({ code: 'custom', path: [path], message });
};

/**
 * Whether this address is SSLCommerz's test host, where no real money moves. Never throws: a value
 * that is no URL still reaches here, beside the issue already raised for it.
 */
export const isSslcommerzSandbox = (url: string | undefined): boolean =>
  url !== undefined &&
  URL.canParse(url) &&
  new URL(url).hostname === EnvConstants.SslcommerzSandboxHost;

/**
 * A test card would confirm a real order, and real groceries would leave the hub unpaid. So
 * production takes the sandbox only when told to, and never once the shop is open to search engines.
 */
const enforceSandboxRules = (env: BaseEnv, ctx: z.RefinementCtx): void => {
  if (env.NODE_ENV !== 'production' || !isSslcommerzSandbox(env.PAYMENT_API_URL)) {
    return;
  }

  if (!env.PAYMENT_SANDBOX_ALLOWED) {
    addIssue(ctx, 'PAYMENT_API_URL', EnvValidationMessages.SslcommerzSandboxInProduction);
    return;
  }

  if (env.SEARCH_LISTING_ENABLED) {
    addIssue(ctx, 'PAYMENT_API_URL', EnvValidationMessages.SslcommerzSandboxAfterLaunch);
  }
};

/**
 * Payment rules for a deployed environment with a real provider selected; the noop default
 * needs none of this, so a host that never configured payments still boots.
 */
const enforcePaymentProviderRules = (env: BaseEnv, ctx: z.RefinementCtx): void => {
  if (env.PAYMENT_PROVIDER === 'noop') {
    return;
  }

  // Same reasoning as email and SMS: a provider missing any credential would boot and then refuse
  // every online payment at request time.
  if (PAYMENT_PROVIDER_REQUIRED_KEYS[env.PAYMENT_PROVIDER].some((key) => env[key] === undefined)) {
    addIssue(ctx, 'PAYMENT_API_URL', EnvValidationMessages.PaymentProviderNotConfigured);
  }

  // The gateway sends the customer's browser back to this origin with a payment id in the
  // query string. Only the payment callback is built from it, hence only checked here.
  if (!env.API_PUBLIC_BASE_URL.startsWith(EnvConstants.HttpsScheme)) {
    addIssue(ctx, 'API_PUBLIC_BASE_URL', EnvValidationMessages.ApiPublicBaseUrlNotHttps);
  }

  // Every call to the gateway goes here with the merchant's credentials: bKash's in headers,
  // SSLCommerz's in the query string. A missing URL is already reported as missing credentials.
  if (
    env.PAYMENT_API_URL !== undefined &&
    !env.PAYMENT_API_URL.startsWith(EnvConstants.HttpsScheme)
  ) {
    addIssue(ctx, 'PAYMENT_API_URL', EnvValidationMessages.PaymentApiUrlNotHttps);
  }

  enforceSandboxRules(env, ctx);
};

/**
 * Storage is optional: without it uploads are unavailable and health reports it as disabled, but
 * the shop still serves. Half a configuration is a typo, though: it would boot looking configured
 * and fail on the first upload.
 */
const enforceStorageProviderRules = (env: BaseEnv, ctx: z.RefinementCtx): void => {
  if ((env.SUPABASE_URL === undefined) !== (env.SUPABASE_SERVICE_ROLE_KEY === undefined)) {
    addIssue(ctx, 'SUPABASE_URL', EnvValidationMessages.SupabaseHalfConfigured);
  }

  if (STORAGE_PROVIDER_REQUIRED_KEYS[env.STORAGE_PROVIDER].some((key) => env[key] === undefined)) {
    addIssue(ctx, 'STORAGE_PROVIDER', EnvValidationMessages.StorageProviderNotConfigured);
  }

  if (
    env.STORAGE_PROVIDER === 'r2' &&
    env.R2_PUBLIC_BASE_URL !== undefined &&
    !env.R2_PUBLIC_BASE_URL.startsWith(EnvConstants.HttpsScheme)
  ) {
    addIssue(ctx, 'R2_PUBLIC_BASE_URL', EnvValidationMessages.R2PublicBaseUrlNotHttps);
  }
};

/**
 * Rules every deployed environment must satisfy, kept out of the base schema so
 * development and test stay cheap to run.
 */
const enforceDeployedEnvRules = (env: BaseEnv, ctx: z.RefinementCtx): void => {
  if (!isDeployedEnv(env.NODE_ENV)) {
    return;
  }

  const missing = DEPLOYED_ENV_REQUIRED_KEYS.filter((key) => env[key] === undefined);
  missing.forEach((key) => addIssue(ctx, key, requiredKeyMessage(key, env.NODE_ENV)));

  // Links in verification and reset emails are built from this. Over plain http a token in
  // the query string travels in clear text, and it is a credential.
  if (!env.APP_PUBLIC_BASE_URL.startsWith(EnvConstants.HttpsScheme)) {
    addIssue(ctx, 'APP_PUBLIC_BASE_URL', EnvValidationMessages.PublicBaseUrlNotHttps);
  }

  if (env.CORS_ALLOWED_ORIGINS.trim().length === 0) {
    addIssue(ctx, 'CORS_ALLOWED_ORIGINS', EnvValidationMessages.CorsAllowlistEmpty);
  }

  enforceStorageProviderRules(env, ctx);

  // A configured (non-noop) provider with no credentials would boot and then fail every send
  // at request time instead of at start-up, where the operator can actually see it.
  const emailProviderMissingCredentials = EMAIL_PROVIDER_REQUIRED_KEYS.some(
    (key) => env[key] === undefined,
  );
  if (env.EMAIL_PROVIDER !== 'noop' && emailProviderMissingCredentials) {
    addIssue(ctx, 'EMAIL_FROM', EnvValidationMessages.EmailProviderNotConfigured);
  }

  // Same reasoning as email: fail at start-up, not on the first customer's code request.
  const smsProviderMissingCredentials = SMS_PROVIDER_REQUIRED_KEYS.some(
    (key) => env[key] === undefined,
  );
  if (env.SMS_PROVIDER !== 'noop' && smsProviderMissingCredentials) {
    addIssue(ctx, 'SMS_API_URL', EnvValidationMessages.SmsProviderNotConfigured);
  }

  enforcePaymentProviderRules(env, ctx);
};

/**
 * Production-only hardening. Staging deliberately keeps Swagger available so QA
 * and the client can read the API contract.
 */
const enforceProductionOnlyRules = (env: BaseEnv, ctx: z.RefinementCtx): void => {
  if (env.NODE_ENV !== 'production') {
    return;
  }

  if (env.SWAGGER_ENABLED) {
    addIssue(ctx, 'SWAGGER_ENABLED', EnvValidationMessages.SwaggerEnabledInProduction);
  }
};

/** Fills defaults that depend on other values, which a per-field `.default()` cannot express. */
const resolveDerivedDefaults = (env: BaseEnv): Env => ({
  ...env,
  WEB_INTERNAL_API_BASE_URL:
    env.WEB_INTERNAL_API_BASE_URL ??
    `${EnvConstants.LoopbackHttpOrigin}:${env.PORT}/${env.API_PREFIX}/${env.API_VERSION}`,
});

/** Half a bootstrap configuration is a typo: it would boot looking configured and do nothing. */
const enforceBootstrapRules = (env: BaseEnv, ctx: z.RefinementCtx): void => {
  if (
    (env.BOOTSTRAP_SUPER_ADMIN_EMAIL === undefined) !==
    (env.BOOTSTRAP_SUPER_ADMIN_TOKEN === undefined)
  ) {
    addIssue(ctx, 'BOOTSTRAP_SUPER_ADMIN_EMAIL', EnvValidationMessages.BootstrapHalfConfigured);
  }
};

export const envSchema = z
  .preprocess(emptyToUndefined, baseEnvSchema)
  .superRefine((env, ctx) => {
    enforceBootstrapRules(env, ctx);
    enforceDeployedEnvRules(env, ctx);
    enforceProductionOnlyRules(env, ctx);
  })
  .transform(resolveDerivedDefaults);
