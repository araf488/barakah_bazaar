import { envSchema } from './env.schema';
import { validateEnv } from './validate-env';

const productionEnv = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:pass@db.example.supabase.co:5432/postgres',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
  CORS_ALLOWED_ORIGINS: 'https://barakahbazaar.com.bd',
  JWT_SECRET: 'a'.repeat(32),
  TOTP_ENCRYPTION_KEY: 'dGhpcnR5LXR3by1ieXRlcy1vZi1rZXktbWF0ZXJpYWwh',
  APP_PUBLIC_BASE_URL: 'https://api.barakahbazaar.com.bd',
};

const bkashCredentials = {
  PAYMENT_PROVIDER: 'bkash',
  PAYMENT_API_URL: 'https://tokenized.sandbox.bka.sh/v1.2.0-beta',
  PAYMENT_APP_KEY: 'app-key',
  PAYMENT_APP_SECRET: 'app-secret',
  PAYMENT_USERNAME: 'merchant-user',

  PAYMENT_PASSWORD: 'merchant-pass',
};

const sslcommerzProductionEnv = {
  PAYMENT_PROVIDER: 'sslcommerz',
  PAYMENT_API_URL: 'https://securepay.sslcommerz.com',
  PAYMENT_STORE_ID: 'store-id',
  PAYMENT_STORE_PASSWORD: 'store-password',
  PAYMENT_FALLBACK_EMAIL: 'receipts@example.com',
  API_PUBLIC_BASE_URL: 'https://api.example.com',
};

/** The credentials plus the https API origin a deployed bkash environment also needs. */
const bkashProductionEnv = {
  ...bkashCredentials,
  API_PUBLIC_BASE_URL: 'https://api.barakahbazaar.com.bd',
};

/** productionEnv minus one key, to prove that key is genuinely required. */
const productionEnvWithout = (key: keyof typeof productionEnv): Record<string, unknown> => {
  const env: Record<string, unknown> = { ...productionEnv };
  delete env[key];
  return env;
};

/** A copy of an environment with neither Supabase Storage key. */
const withoutSupabase = (env: Record<string, unknown>): Record<string, unknown> => {
  const copy = { ...env };
  delete copy.SUPABASE_URL;
  delete copy.SUPABASE_SERVICE_ROLE_KEY;
  return copy;
};

const stagingEnv = {
  NODE_ENV: 'staging',
  DATABASE_URL: 'postgresql://user:pass@db.example.supabase.co:5432/postgres',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
  CORS_ALLOWED_ORIGINS: 'https://stage.barakahbazaar.com.bd',
  JWT_SECRET: 'a'.repeat(32),
  TOTP_ENCRYPTION_KEY: 'dGhpcnR5LXR3by1ieXRlcy1vZi1rZXktbWF0ZXJpYWwh',
  APP_PUBLIC_BASE_URL: 'https://stage-api.barakahbazaar.com.bd',
};

/** stagingEnv minus one key, to prove that key is genuinely required. */
const stagingEnvWithout = (key: keyof typeof stagingEnv): Record<string, unknown> => {
  const env: Record<string, unknown> = { ...stagingEnv };
  delete env[key];
  return env;
};

describe('validateEnv', () => {
  describe('defaults', () => {
    it('boots with an empty environment, so a fresh clone runs', () => {
      const env = validateEnv({});

      expect(env.NODE_ENV).toBe('development');
      expect(env.PORT).toBe(3000);
      expect(env.API_PREFIX).toBe('api');
      expect(env.API_VERSION).toBe('v1');
    });

    it('defaults Swagger and the queue to off', () => {
      const env = validateEnv({});

      expect(env.SWAGGER_ENABLED).toBe(false);
      expect(env.QUEUE_ENABLED).toBe(false);
    });

    it('defaults the SMS provider to noop so tests spend no credits', () => {
      expect(validateEnv({}).SMS_PROVIDER).toBe('noop');
    });

    it('defaults the identity vars, so a fresh clone still boots', () => {
      const env = validateEnv({});

      expect(env.JWT_SECRET).toBeUndefined();
      expect(env.JWT_ISSUER).toBe('barakah-bazaar-api');
      expect(env.JWT_AUDIENCE).toBe('barakah-bazaar');
      expect(env.TOTP_ENCRYPTION_KEY).toBeUndefined();
      expect(env.SCRYPT_COST_LOG2).toBe(15);
      expect(env.SCRYPT_BLOCK_SIZE).toBe(8);
      expect(env.SCRYPT_PARALLELISM).toBe(3);
      expect(env.AUTH_RATE_LIMIT).toBe(10);
      expect(env.AUTH_SETTINGS_CACHE_SECONDS).toBe(60);
      expect(env.SESSION_TOUCH_INTERVAL_MINUTES).toBe(5);
      expect(env.APP_PUBLIC_BASE_URL).toBe('http://localhost:3000');
    });

    it('declares the SMTP settings, unset apart from the port, ahead of any adapter', () => {
      // No sender reads these yet. They are validated now so the environment contract is in
      // one place, and so a deploy that sets them is not rejected.
      const env = validateEnv({});

      expect(env.EMAIL_SMTP_HOST).toBeUndefined();
      expect(env.EMAIL_SMTP_PORT).toBe(587);
      expect(env.EMAIL_SMTP_USER).toBeUndefined();
      expect(env.EMAIL_SMTP_PASSWORD).toBeUndefined();
      expect(env.EMAIL_SMTP_SECURE).toBe(false);
    });

    it('defaults the email sender name and verification ttl, so a fresh clone boots', () => {
      const env = validateEnv({});

      expect(env.EMAIL_FROM_NAME).toBe('Barakah Bazaar');
      expect(env.EMAIL_VERIFICATION_TTL_HOURS).toBe(24);
    });

    it('defaults the password reset ttl to one hour, so a fresh clone boots', () => {
      expect(validateEnv({}).PASSWORD_RESET_TTL_MINUTES).toBe(60);
    });

    it('rejects a password reset ttl of zero', () => {
      expect(() => validateEnv({ PASSWORD_RESET_TTL_MINUTES: '0' })).toThrow();
    });

    it('rejects a password reset ttl longer than a day, since the credential is account takeover', () => {
      expect(() => validateEnv({ PASSWORD_RESET_TTL_MINUTES: '1441' })).toThrow();
    });

    it('defaults the write rate limit, so writes are bounded without configuration', () => {
      expect(validateEnv({}).WRITE_RATE_LIMIT).toBe(60);
    });

    it('rejects a write rate limit of zero rather than silently blocking every write', () => {
      expect(() => validateEnv({ WRITE_RATE_LIMIT: '0' })).toThrow();
    });

    it('defaults the payment callback rate limit to 60 per minute', () => {
      expect(validateEnv({}).PAYMENT_CALLBACK_RATE_LIMIT).toBe(60);
    });

    it('reads a configured payment callback rate limit', () => {
      expect(validateEnv({ PAYMENT_CALLBACK_RATE_LIMIT: '200' }).PAYMENT_CALLBACK_RATE_LIMIT).toBe(
        200,
      );
    });

    it.each(['0', '-1', '1.5', 'abc'])('rejects %p as a payment callback rate limit', (value) => {
      expect(() => validateEnv({ PAYMENT_CALLBACK_RATE_LIMIT: value })).toThrow(
        /PAYMENT_CALLBACK_RATE_LIMIT/,
      );
    });

    it('defaults the trusted proxy hops to 0, leaving trust proxy off', () => {
      expect(validateEnv({}).TRUST_PROXY_HOPS).toBe(0);
    });

    it.each([
      ['0', 0],
      ['1', 1],
      ['3', 3],
    ])('reads TRUST_PROXY_HOPS=%p as %d', (value, expected) => {
      expect(validateEnv({ TRUST_PROXY_HOPS: value }).TRUST_PROXY_HOPS).toBe(expected);
    });

    it.each(['-1', '1.5', 'abc'])('rejects %p as a trusted proxy hop count', (value) => {
      expect(() => validateEnv({ TRUST_PROXY_HOPS: value })).toThrow(/TRUST_PROXY_HOPS/);
    });
  });

  describe('coercion', () => {
    it('coerces a numeric port from its string form', () => {
      expect(validateEnv({ PORT: '8080' }).PORT).toBe(8080);
    });

    it('parses boolean flags from strings', () => {
      expect(validateEnv({ SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED).toBe(true);
    });

    it('treats an empty string as unset rather than an invalid value', () => {
      expect(validateEnv({ SUPABASE_URL: '' }).SUPABASE_URL).toBeUndefined();
    });

    it('falls back to the default for a coerced numeric field left empty, not zero', () => {
      // `.env` files carry an empty string, not an absent key, for "unset" — a coerced
      // numeric field must fall back to its configured default rather than `z.coerce.number()`
      // reading '' as 0. This is what keeps AuthSettingsService's cache from silently
      // defaulting to "never cache", which would add a database read to every authenticated
      // request.
      expect(validateEnv({ AUTH_SETTINGS_CACHE_SECONDS: '' }).AUTH_SETTINGS_CACHE_SECONDS).toBe(60);
    });
  });

  describe('rejections', () => {
    it('rejects a non-numeric port', () => {
      expect(() => validateEnv({ PORT: 'not-a-port' })).toThrow(/PORT/);
    });

    it('rejects an out-of-range port', () => {
      expect(() => validateEnv({ PORT: '70000' })).toThrow(/PORT/);
    });

    it('rejects an unknown NODE_ENV', () => {
      expect(() => validateEnv({ NODE_ENV: 'staging-2' })).toThrow(/NODE_ENV/);
    });

    it('rejects a malformed Supabase URL', () => {
      expect(() => validateEnv({ SUPABASE_URL: 'not-a-url' })).toThrow(/SUPABASE_URL/);
    });

    it('rejects a SCRYPT_COST_LOG2 outside 12-20', () => {
      expect(() => validateEnv({ SCRYPT_COST_LOG2: '11' })).toThrow(/SCRYPT_COST_LOG2/);
      expect(() => validateEnv({ SCRYPT_COST_LOG2: '21' })).toThrow(/SCRYPT_COST_LOG2/);
    });

    it('reports every problem in one message', () => {
      // Order follows the schema, not the input, so assert on content only.
      let message = '';
      try {
        validateEnv({ PORT: 'nope', NODE_ENV: 'nope' });
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toContain('PORT');
      expect(message).toContain('NODE_ENV');
    });
  });

  describe('first SUPER_ADMIN bootstrap', () => {
    const token = 'operator-chosen-token-0123456789abcdefghijkl';

    it('leaves both keys unset by default', () => {
      const env = validateEnv({});

      expect(env.BOOTSTRAP_SUPER_ADMIN_EMAIL).toBeUndefined();
      expect(env.BOOTSTRAP_SUPER_ADMIN_TOKEN).toBeUndefined();
    });

    it('accepts both keys together, in production too', () => {
      const env = validateEnv({
        ...productionEnv,
        BOOTSTRAP_SUPER_ADMIN_EMAIL: 'owner@barakahstore.org',
        BOOTSTRAP_SUPER_ADMIN_TOKEN: token,
      });

      expect(env.BOOTSTRAP_SUPER_ADMIN_EMAIL).toBe('owner@barakahstore.org');
      expect(env.BOOTSTRAP_SUPER_ADMIN_TOKEN).toBe(token);
    });

    it('rejects the email without the token', () => {
      expect(() => validateEnv({ BOOTSTRAP_SUPER_ADMIN_EMAIL: 'owner@barakahstore.org' })).toThrow(
        'BOOTSTRAP_SUPER_ADMIN_EMAIL and BOOTSTRAP_SUPER_ADMIN_TOKEN must be set together, or both left unset',
      );
    });

    it('rejects the token without the email', () => {
      expect(() => validateEnv({ BOOTSTRAP_SUPER_ADMIN_TOKEN: token })).toThrow(
        /must be set together/,
      );
    });

    it('rejects a malformed email', () => {
      expect(() =>
        validateEnv({
          BOOTSTRAP_SUPER_ADMIN_EMAIL: 'not-an-email',
          BOOTSTRAP_SUPER_ADMIN_TOKEN: token,
        }),
      ).toThrow(/BOOTSTRAP_SUPER_ADMIN_EMAIL/);
    });

    it.each([
      ['shorter than 32 characters', 'a'.repeat(31)],
      ['longer than 128 characters', 'a'.repeat(129)],
      ['carrying characters a query string would mangle', `${'a'.repeat(32)}+/=`],
    ])('rejects a token %s', (_label, value) => {
      expect(() =>
        validateEnv({
          BOOTSTRAP_SUPER_ADMIN_EMAIL: 'owner@barakahstore.org',
          BOOTSTRAP_SUPER_ADMIN_TOKEN: value,
        }),
      ).toThrow(
        'BOOTSTRAP_SUPER_ADMIN_TOKEN must be 32 to 128 characters of A-Z, a-z, 0-9, "-" or "_"',
      );
    });

    it('accepts a token of exactly 32 and of exactly 128 URL-safe characters', () => {
      ['A-_z'.repeat(8), 'A-_z'.repeat(32)].forEach((value) => {
        expect(() =>
          validateEnv({
            BOOTSTRAP_SUPER_ADMIN_EMAIL: 'owner@barakahstore.org',
            BOOTSTRAP_SUPER_ADMIN_TOKEN: value,
          }),
        ).not.toThrow();
      });
    });
  });

  describe('production hardening', () => {
    it('accepts a fully configured production environment', () => {
      expect(() => validateEnv(productionEnv)).not.toThrow();
    });

    it('requires DATABASE_URL', () => {
      expect(() => validateEnv(productionEnvWithout('DATABASE_URL'))).toThrow(
        /DATABASE_URL is required/,
      );
    });

    it('boots without Supabase, which only provides optional Storage', () => {
      expect(() => validateEnv(withoutSupabase(productionEnv))).not.toThrow();
    });

    it('refuses half a Supabase configuration', () => {
      expect(() => validateEnv(productionEnvWithout('SUPABASE_SERVICE_ROLE_KEY'))).toThrow(
        'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set together, or both left unset',
      );
      expect(() => validateEnv(productionEnvWithout('SUPABASE_URL'))).toThrow(
        'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set together, or both left unset',
      );
    });

    it('refuses to expose Swagger', () => {
      expect(() => validateEnv({ ...productionEnv, SWAGGER_ENABLED: 'true' })).toThrow(
        /SWAGGER_ENABLED must be false in production/,
      );
    });

    it('refuses an empty CORS allowlist', () => {
      expect(() => validateEnv({ ...productionEnv, CORS_ALLOWED_ORIGINS: '  ' })).toThrow(
        /CORS_ALLOWED_ORIGINS must list/,
      );
    });

    it('requires a stable signing secret, so tokens survive a restart', () => {
      // Without it the app still boots on a per-process random key — and every instance
      // behind the load balancer rejects the tokens the others issued.
      expect(() => validateEnv(productionEnvWithout('JWT_SECRET'))).toThrow(
        /JWT_SECRET is required when NODE_ENV=production/,
      );
    });

    it('requires the TOTP encryption key, without which enrolled staff cannot sign in', () => {
      expect(() => validateEnv(productionEnvWithout('TOTP_ENCRYPTION_KEY'))).toThrow(
        /TOTP_ENCRYPTION_KEY is required when NODE_ENV=production/,
      );
    });

    it('refuses a public base URL that is not https', () => {
      // Verification and reset links are built from it, and a link carries a credential.
      // The cleartext URL is the input under test: the assertion is that it is rejected.
      // eslint-disable-next-line sonarjs/no-clear-text-protocols
      const insecure = 'http://barakahbazaar.com.bd';

      expect(() => validateEnv({ ...productionEnv, APP_PUBLIC_BASE_URL: insecure })).toThrow(
        /APP_PUBLIC_BASE_URL must begin with https/,
      );
    });

    it('refuses a configured email provider with no credentials', () => {
      expect(() =>
        validateEnv({ ...productionEnv, EMAIL_PROVIDER: 'smtp', EMAIL_FROM: undefined }),
      ).toThrow(/EMAIL_FROM and the EMAIL_SMTP_\* credentials are required/);
    });

    it('refuses a configured SMS provider with no credentials', () => {
      expect(() => validateEnv({ ...productionEnv, SMS_PROVIDER: 'alpha-sms' })).toThrow(
        /SMS_PROVIDER is set but SMS_API_URL and SMS_API_KEY are not\./,
      );
    });

    it('refuses a configured SMS provider with only the URL', () => {
      expect(() =>
        validateEnv({
          ...productionEnv,
          SMS_PROVIDER: 'alpha-sms',
          SMS_API_URL: 'https://api.sms.net.bd/sendsms',
        }),
      ).toThrow(/SMS_API_KEY|SMS_API_URL and SMS_API_KEY/);
    });

    it('accepts a configured SMS provider with its URL and key', () => {
      expect(() =>
        validateEnv({
          ...productionEnv,
          SMS_PROVIDER: 'alpha-sms',
          SMS_API_URL: 'https://api.sms.net.bd/sendsms',
          SMS_API_KEY: 'key',
        }),
      ).not.toThrow();
    });

    it('accepts the noop SMS provider with no credentials', () => {
      expect(() => validateEnv({ ...productionEnv, SMS_PROVIDER: 'noop' })).not.toThrow();
    });

    it('stays permissive in development', () => {
      expect(() => validateEnv({ NODE_ENV: 'development', SWAGGER_ENABLED: 'true' })).not.toThrow();
    });

    it('stays permissive in test, since the whole e2e suite boots with NODE_ENV=test', () => {
      expect(() => validateEnv({ NODE_ENV: 'test', SWAGGER_ENABLED: 'true' })).not.toThrow();
    });
  });

  describe('staging hardening', () => {
    it('accepts a fully configured staging environment', () => {
      expect(() => validateEnv(stagingEnv)).not.toThrow();
    });

    it('requires DATABASE_URL', () => {
      expect(() => validateEnv(stagingEnvWithout('DATABASE_URL'))).toThrow(
        /DATABASE_URL is required when NODE_ENV=staging/,
      );
    });

    it('boots without Supabase, and refuses half of it', () => {
      expect(() => validateEnv(withoutSupabase(stagingEnv))).not.toThrow();
      expect(() => validateEnv(stagingEnvWithout('SUPABASE_URL'))).toThrow(
        'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set together, or both left unset',
      );
    });

    it('refuses an empty CORS allowlist', () => {
      expect(() => validateEnv({ ...stagingEnv, CORS_ALLOWED_ORIGINS: '  ' })).toThrow(
        /CORS_ALLOWED_ORIGINS must list/,
      );
    });

    it('permits Swagger, because QA and the client need the docs page', () => {
      expect(() => validateEnv({ ...stagingEnv, SWAGGER_ENABLED: 'true' })).not.toThrow();
    });

    it('names staging, not production, in the missing-key message', () => {
      let message = '';
      try {
        validateEnv(stagingEnvWithout('DATABASE_URL'));
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toContain('NODE_ENV=staging');
      expect(message).not.toContain('NODE_ENV=production');
    });

    it('requires the identity secrets here too, not only in production', () => {
      expect(() => validateEnv(stagingEnvWithout('JWT_SECRET'))).toThrow(
        /JWT_SECRET is required when NODE_ENV=staging/,
      );
      expect(() => validateEnv(stagingEnvWithout('TOTP_ENCRYPTION_KEY'))).toThrow(
        /TOTP_ENCRYPTION_KEY is required when NODE_ENV=staging/,
      );
    });

    it('refuses a public base URL that is not https', () => {
      // eslint-disable-next-line sonarjs/no-clear-text-protocols
      const insecure = 'http://stage.barakahbazaar.com.bd';

      expect(() => validateEnv({ ...stagingEnv, APP_PUBLIC_BASE_URL: insecure })).toThrow(
        /APP_PUBLIC_BASE_URL must begin with https/,
      );
    });
  });

  describe('storage provider', () => {
    const r2 = {
      STORAGE_PROVIDER: 'r2',
      R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
      R2_BUCKET: 'shop-pictures',
      R2_ACCESS_KEY_ID: 'key-id',
      R2_SECRET_ACCESS_KEY: 'key-value',
      R2_PUBLIC_BASE_URL: 'https://images.example.com',
    };

    it('is off by default', () => {
      expect(validateEnv({}).STORAGE_PROVIDER).toBe('noop');
    });

    it('accepts R2 in production with all five settings', () => {
      expect(validateEnv({ ...productionEnv, ...r2 }).R2_BUCKET).toBe('shop-pictures');
    });

    it.each([
      'R2_ACCOUNT_ID',
      'R2_BUCKET',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_PUBLIC_BASE_URL',
    ])('refuses R2 in production without %s', (key) => {
      expect(() => validateEnv({ ...productionEnv, ...r2, [key]: '' })).toThrow(
        'STORAGE_PROVIDER is set but its settings are not.',
      );
    });

    it('refuses Supabase in staging without its keys', () => {
      expect(() =>
        validateEnv({ ...withoutSupabase(stagingEnv), STORAGE_PROVIDER: 'supabase' }),
      ).toThrow('STORAGE_PROVIDER is set but its settings are not.');
    });

    it('accepts Supabase in production with its keys', () => {
      expect(() => validateEnv({ ...productionEnv, STORAGE_PROVIDER: 'supabase' })).not.toThrow();
    });

    it('refuses to serve pictures over http in production', () => {
      expect(() =>
        validateEnv({ ...productionEnv, ...r2, R2_PUBLIC_BASE_URL: 'http://images.example.com' }),
      ).toThrow('R2_PUBLIC_BASE_URL must begin with https:// in a deployed environment');
    });

    it('refuses an account id that is a whole address', () => {
      expect(() => validateEnv({ R2_ACCOUNT_ID: 'https://abc.r2.cloudflarestorage.com' })).toThrow(
        'R2_ACCOUNT_ID must be the 32-character account id alone, not an address',
      );
    });

    it('stays permissive in development', () => {
      expect(() => validateEnv({ STORAGE_PROVIDER: 'r2' })).not.toThrow();
    });
  });

  describe('payment provider', () => {
    const PAYMENT_KEYS = [
      'PAYMENT_API_URL',
      'PAYMENT_APP_KEY',
      'PAYMENT_APP_SECRET',
      'PAYMENT_USERNAME',
      'PAYMENT_PASSWORD',
    ] as const;

    const without = (key: (typeof PAYMENT_KEYS)[number]): Record<string, unknown> => {
      const env: Record<string, unknown> = { ...bkashProductionEnv };
      delete env[key];
      return env;
    };

    it('accepts bkash in production with all five credentials and an https API URL', () => {
      expect(() => validateEnv({ ...productionEnv, ...bkashProductionEnv })).not.toThrow();
    });

    it.each(PAYMENT_KEYS)('refuses bkash in production without %s', (key) => {
      expect(() => validateEnv({ ...productionEnv, ...without(key) })).toThrow(
        /PAYMENT_PROVIDER is set but its credentials are not\./,
      );
    });

    it('reports the missing credentials against PAYMENT_API_URL', () => {
      const result = envSchema.safeParse({
        ...productionEnv,
        ...without('PAYMENT_PASSWORD'),
      });

      expect(result.success).toBe(false);
      expect(result.error?.issues).toEqual([
        expect.objectContaining({
          path: ['PAYMENT_API_URL'],
          message: 'PAYMENT_PROVIDER is set but its credentials are not.',
        }),
      ]);
    });

    it('refuses bkash in staging without credentials too', () => {
      expect(() => validateEnv({ ...stagingEnv, PAYMENT_PROVIDER: 'bkash' })).toThrow(
        /PAYMENT_PROVIDER is set but its credentials are not\./,
      );
    });

    it('accepts the noop provider with no credentials in production', () => {
      expect(() => validateEnv({ ...productionEnv, PAYMENT_PROVIDER: 'noop' })).not.toThrow();
    });

    it('accepts bkash with no credentials in development', () => {
      expect(() =>
        validateEnv({ NODE_ENV: 'development', PAYMENT_PROVIDER: 'bkash' }),
      ).not.toThrow();
    });

    describe('sslcommerz', () => {
      const issuesOf = (env: Record<string, unknown>) =>
        envSchema
          .safeParse(env)
          .error?.issues.map(({ path, message }) => ({ path: path.join('.'), message }));

      it('is accepted in production with its credentials and an https API URL', () => {
        const env = validateEnv({ ...productionEnv, ...sslcommerzProductionEnv });

        expect(env.PAYMENT_PROVIDER).toBe('sslcommerz');
        expect(env.PAYMENT_STORE_ID).toBe('store-id');
        expect(env.PAYMENT_STORE_PASSWORD).toBe('store-password');
        expect(env.PAYMENT_FALLBACK_EMAIL).toBe('receipts@example.com');
      });

      it.each([
        'PAYMENT_API_URL',
        'PAYMENT_STORE_ID',
        'PAYMENT_STORE_PASSWORD',
        'PAYMENT_FALLBACK_EMAIL',
      ])('is refused in production and staging without %s', (key) => {
        const env = { ...sslcommerzProductionEnv, [key]: undefined };
        const expected = [
          {
            path: 'PAYMENT_API_URL',
            message: 'PAYMENT_PROVIDER is set but its credentials are not.',
          },
        ];

        expect(issuesOf({ ...productionEnv, ...env })).toEqual(expected);
        expect(issuesOf({ ...stagingEnv, ...env })).toEqual(expected);
      });

      it('does not take the bKash credentials for its own', () => {
        expect(() =>
          validateEnv({ ...productionEnv, ...bkashProductionEnv, PAYMENT_PROVIDER: 'sslcommerz' }),
        ).toThrow(/PAYMENT_PROVIDER is set but its credentials are not\./);
      });

      it('is accepted with no credentials in development', () => {
        expect(() =>
          validateEnv({ NODE_ENV: 'development', PAYMENT_PROVIDER: 'sslcommerz' }),
        ).not.toThrow();
      });

      it.each(['PAYMENT_API_URL', 'API_PUBLIC_BASE_URL'])(
        'is refused in production and staging when %s is http',
        (key) => {
          const env = { ...sslcommerzProductionEnv, [key]: 'http://plain.example.com' };
          const expected = [
            { path: key, message: `${key} must begin with https:// in a deployed environment` },
          ];

          expect(issuesOf({ ...productionEnv, ...env })).toEqual(expected);
          expect(issuesOf({ ...stagingEnv, ...env })).toEqual(expected);
        },
      );

      it.each(['https://sandbox.sslcommerz.com', 'https://SANDBOX.sslcommerz.com:443/'])(
        'refuses the sandbox %s in production, where a test card would pay for a real order',
        (url) => {
          const env = { ...sslcommerzProductionEnv, PAYMENT_API_URL: url };

          expect(issuesOf({ ...productionEnv, ...env })).toEqual([
            {
              path: 'PAYMENT_API_URL',
              message:
                'PAYMENT_API_URL is the SSLCommerz sandbox, which must not be used in production',
            },
          ]);
          expect(issuesOf({ ...stagingEnv, ...env })).toBeUndefined();
        },
      );

      it('takes the sandbox in production once PAYMENT_SANDBOX_ALLOWED is true, before launch', () => {
        const env = {
          ...productionEnv,
          ...sslcommerzProductionEnv,
          PAYMENT_API_URL: 'https://sandbox.sslcommerz.com',
          PAYMENT_SANDBOX_ALLOWED: 'true',
        };

        expect(issuesOf(env)).toBeUndefined();
        expect(issuesOf({ ...env, SEARCH_LISTING_ENABLED: 'false' })).toBeUndefined();
      });

      it('refuses the sandbox again once search engines may list the shop', () => {
        const env = {
          ...productionEnv,
          ...sslcommerzProductionEnv,
          PAYMENT_SANDBOX_ALLOWED: 'true',
          SEARCH_LISTING_ENABLED: 'true',
        };

        expect(issuesOf({ ...env, PAYMENT_API_URL: 'https://sandbox.sslcommerz.com' })).toEqual([
          {
            path: 'PAYMENT_API_URL',
            message:
              'PAYMENT_API_URL is the SSLCommerz sandbox, which must not be used once SEARCH_LISTING_ENABLED is true',
          },
        ]);
        expect(issuesOf(env)).toBeUndefined();
      });

      it('keeps the sandbox refused by default', () => {
        expect(validateEnv({}).PAYMENT_SANDBOX_ALLOWED).toBe(false);
      });

      it('names the setting, rather than crashing, when the API URL is not a URL', () => {
        const env = { ...sslcommerzProductionEnv, PAYMENT_API_URL: 'sandbox' };

        expect(() => validateEnv({ ...productionEnv, ...env })).toThrow(/PAYMENT_API_URL/);
        expect(issuesOf({ ...productionEnv, ...env })?.[0].path).toBe('PAYMENT_API_URL');
      });

      it.each(['not-an-email', `${'a'.repeat(39)}@example.com`])(
        'refuses %s as the fallback email',
        (email) => {
          expect(() => validateEnv({ PAYMENT_FALLBACK_EMAIL: email })).toThrow(
            /PAYMENT_FALLBACK_EMAIL/,
          );
        },
      );
    });

    describe('PAYMENT_API_URL scheme', () => {
      // The cleartext URL is the input under test: the assertion is that it is rejected.
      // eslint-disable-next-line sonarjs/no-clear-text-protocols
      const insecureGateway = 'http://tokenized.sandbox.bka.sh/v1.2.0-beta';

      it('refuses an http gateway URL in production with bkash, since it carries the app secret', () => {
        expect(() =>
          validateEnv({
            ...productionEnv,
            ...bkashProductionEnv,
            PAYMENT_API_URL: insecureGateway,
          }),
        ).toThrow(/PAYMENT_API_URL must begin with https/);
      });

      it('refuses an http gateway URL in staging with bkash', () => {
        expect(() =>
          validateEnv({ ...stagingEnv, ...bkashProductionEnv, PAYMENT_API_URL: insecureGateway }),
        ).toThrow(/PAYMENT_API_URL must begin with https/);
      });

      it('reports the issue against PAYMENT_API_URL', () => {
        const result = envSchema.safeParse({
          ...productionEnv,
          ...bkashProductionEnv,
          PAYMENT_API_URL: insecureGateway,
        });

        expect(result.error?.issues).toEqual([
          expect.objectContaining({
            path: ['PAYMENT_API_URL'],
            message: 'PAYMENT_API_URL must begin with https:// in a deployed environment',
          }),
        ]);
      });

      it('accepts an http gateway URL in development with bkash', () => {
        expect(() =>
          validateEnv({
            NODE_ENV: 'development',
            ...bkashCredentials,
            PAYMENT_API_URL: insecureGateway,
          }),
        ).not.toThrow();
      });

      it('accepts an http gateway URL in production while the provider is noop', () => {
        expect(() =>
          validateEnv({
            ...productionEnv,
            PAYMENT_PROVIDER: 'noop',
            PAYMENT_API_URL: insecureGateway,
          }),
        ).not.toThrow();
      });
    });
  });

  describe('API_PUBLIC_BASE_URL', () => {
    // The cleartext URLs are the input under test: the assertion is that they are rejected.
    // eslint-disable-next-line sonarjs/no-clear-text-protocols
    const insecure = 'http://api.barakahbazaar.com.bd';

    it('defaults to the local API', () => {
      expect(validateEnv({}).API_PUBLIC_BASE_URL).toBe('http://localhost:3000');
    });

    it('is not required in production while the provider is noop, so existing hosts still boot', () => {
      expect(() => validateEnv(productionEnv)).not.toThrow();
      expect(validateEnv(productionEnv).API_PUBLIC_BASE_URL).toBe('http://localhost:3000');
    });

    it('is not required in staging while the provider is noop', () => {
      expect(() => validateEnv(stagingEnv)).not.toThrow();
    });

    it('refuses the http default in production with bkash', () => {
      expect(() => validateEnv({ ...productionEnv, ...bkashCredentials })).toThrow(
        /API_PUBLIC_BASE_URL must begin with https/,
      );
    });

    it('refuses an explicit http value in production with bkash', () => {
      expect(() =>
        validateEnv({ ...productionEnv, ...bkashCredentials, API_PUBLIC_BASE_URL: insecure }),
      ).toThrow(/API_PUBLIC_BASE_URL must begin with https/);
    });

    it('reports the issue against API_PUBLIC_BASE_URL', () => {
      const result = envSchema.safeParse({ ...productionEnv, ...bkashCredentials });

      expect(result.error?.issues).toEqual([
        expect.objectContaining({
          path: ['API_PUBLIC_BASE_URL'],
          message: 'API_PUBLIC_BASE_URL must begin with https:// in a deployed environment',
        }),
      ]);
    });

    it('refuses an http value in staging with bkash', () => {
      expect(() =>
        validateEnv({ ...stagingEnv, ...bkashCredentials, API_PUBLIC_BASE_URL: insecure }),
      ).toThrow(/API_PUBLIC_BASE_URL must begin with https/);
    });

    it('accepts an https value in production with bkash', () => {
      expect(() =>
        validateEnv({
          ...productionEnv,
          ...bkashCredentials,
          API_PUBLIC_BASE_URL: 'https://api.barakahbazaar.com.bd',
        }),
      ).not.toThrow();
    });

    it('accepts http in development with bkash', () => {
      expect(() => validateEnv({ NODE_ENV: 'development', ...bkashCredentials })).not.toThrow();
    });
  });

  describe('web mount', () => {
    it('defaults WEB_ENABLED to off, so the API runs alone exactly as before', () => {
      expect(validateEnv({}).WEB_ENABLED).toBe(false);
    });

    it('parses WEB_ENABLED=true', () => {
      expect(validateEnv({ WEB_ENABLED: 'true' }).WEB_ENABLED).toBe(true);
    });

    it('defaults SEARCH_LISTING_ENABLED to off, so a shop not launched yet stays unlisted', () => {
      expect(validateEnv({}).SEARCH_LISTING_ENABLED).toBe(false);
    });

    it('parses SEARCH_LISTING_ENABLED=true', () => {
      expect(validateEnv({ SEARCH_LISTING_ENABLED: 'true' }).SEARCH_LISTING_ENABLED).toBe(true);
    });

    it('rejects a SEARCH_LISTING_ENABLED value that is not true or false', () => {
      expect(() => validateEnv({ SEARCH_LISTING_ENABLED: 'on' })).toThrow(/SEARCH_LISTING_ENABLED/);
    });

    it('rejects a WEB_ENABLED value that is not true or false', () => {
      expect(() => validateEnv({ WEB_ENABLED: 'yes' })).toThrow(/WEB_ENABLED/);
    });

    it('defaults the internal API base URL to the loopback address on the default port', () => {
      expect(validateEnv({}).WEB_INTERNAL_API_BASE_URL).toBe('http://127.0.0.1:3000/api/v1');
    });

    it('builds the default internal API base URL from the configured port', () => {
      expect(validateEnv({ PORT: '4100' }).WEB_INTERNAL_API_BASE_URL).toBe(
        'http://127.0.0.1:4100/api/v1',
      );
    });

    it('treats an empty internal API base URL as unset and falls back to the default', () => {
      expect(validateEnv({ WEB_INTERNAL_API_BASE_URL: '' }).WEB_INTERNAL_API_BASE_URL).toBe(
        'http://127.0.0.1:3000/api/v1',
      );
    });

    it('keeps an explicit internal API base URL', () => {
      expect(
        validateEnv({ WEB_INTERNAL_API_BASE_URL: 'http://127.0.0.1:8080/backend/v9' })
          .WEB_INTERNAL_API_BASE_URL,
      ).toBe('http://127.0.0.1:8080/backend/v9');
    });

    it('rejects an internal API base URL that is not a URL', () => {
      expect(() => validateEnv({ WEB_INTERNAL_API_BASE_URL: 'not a url' })).toThrow(
        /WEB_INTERNAL_API_BASE_URL/,
      );
    });
  });

  describe('phone verification limits', () => {
    it.each([
      ['PHONE_CODE_RESEND_COOLDOWN_SECONDS', 60],
      ['PHONE_CODE_DAILY_LIMIT_PER_NUMBER', 5],
      ['PHONE_CODE_DAILY_LIMIT_PER_ACCOUNT', 5],
      ['SMS_DAILY_LIMIT', 500],
      ['AUTH_PHONE_RATE_LIMIT', 5],
      ['ORDER_LOOKUP_RATE_LIMIT', 15],
    ])('defaults %s to %d when absent', (key, expected) => {
      expect(validateEnv({})[key as keyof ReturnType<typeof validateEnv>]).toBe(expected);
    });

    it.each([
      'PHONE_CODE_RESEND_COOLDOWN_SECONDS',
      'PHONE_CODE_DAILY_LIMIT_PER_NUMBER',
      'PHONE_CODE_DAILY_LIMIT_PER_ACCOUNT',
      'SMS_DAILY_LIMIT',
      'AUTH_PHONE_RATE_LIMIT',
      'ORDER_LOOKUP_RATE_LIMIT',
    ])('rejects 0 and a non-number for %s', (key) => {
      expect(() => validateEnv({ [key]: '0' })).toThrow();
      expect(() => validateEnv({ [key]: 'abc' })).toThrow();
    });
  });
});
