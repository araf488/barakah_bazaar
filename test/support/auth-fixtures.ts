import { execFileSync } from 'node:child_process';
import { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import request from 'supertest';
import { PrismaClient, User, UserRole } from '../../src/infra/prisma/prisma-client';
import { PasswordHasher, ScryptParameters } from '../../src/modules/auth/crypto/password-hasher';
import { EmailMessage, EmailSender } from '../../src/modules/notification/ports/email-sender.port';

/**
 * Deliberately cheap. Production hashes at 2^15, which costs roughly a second per hash — fine
 * for one login, ruinous for a suite that seeds a user per test. The e2e suite sets the same
 * values in its environment so the app never decides a seeded hash needs rewriting.
 */
export const SEED_SCRYPT_PARAMETERS: ScryptParameters = {
  costLog2: 12,
  blockSize: 8,
  parallelism: 1,
};

/**
 * The database the end-to-end suite runs against — the throwaway `postgres-test` container
 * from docker-compose.yml, or the identically-shaped service container in CI.
 *
 * Read from `TEST_DATABASE_URL`, never from `DATABASE_URL`: the latter is a developer's real
 * project on most machines, and the whole point of the guard below is that this file cannot
 * migrate one of those.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://barakah:barakah@localhost:5433/barakah_test?schema=public';

/** Hosts a migration may be applied to. Anything else is somebody's real data. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * What a developer sees when the container is not up. Named rather than inline so the message
 * that explains how to fix it cannot drift from the check that produces it.
 */
export const DATABASE_UNREACHABLE_MESSAGE =
  `Cannot reach the test database at ${TEST_DATABASE_URL}.\n` +
  'Start it with:  docker compose up -d postgres-test\n' +
  'This suite needs a real Postgres — that is the point of it.';

/**
 * Refuses to go any further unless the target is unmistakably a local throwaway.
 *
 * The standing rule is that migrations are never applied to a live or shared database. A
 * container on localhost that is created empty and discarded after the run is neither — but a
 * mistyped or inherited `TEST_DATABASE_URL` pointing at a Supabase project would be, and the
 * migration this file runs is destructive (it drops a column). So the host is checked rather
 * than trusted, and the failure is loud.
 */
const assertLocal = (url: string): void => {
  const host = new URL(url).hostname;

  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to migrate ${host}: the e2e suite only ever touches a local throwaway database. ` +
        'Set TEST_DATABASE_URL to the postgres-test container.',
    );
  }
};

/** True when the test database is up and accepting queries. */
export const isTestDatabaseReachable = async (): Promise<boolean> => {
  const client = testPrisma();

  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  } finally {
    await client.$disconnect();
  }
};

/**
 * Applies every migration to the test database.
 *
 * `migrate deploy`, not `migrate dev`: deploy applies the committed migration files and
 * nothing else — it never generates a migration, never resets, and never prompts. The
 * migration history is therefore exercised exactly as a deployment would exercise it, which
 * is the second reason this suite is worth its container: a migration that does not apply
 * cleanly fails here rather than on a real database.
 */
export const applyMigrations = (): void => {
  assertLocal(TEST_DATABASE_URL);

  // `npx` is resolved from PATH by design: this is a test helper run from the repo, and an
  // absolute path would break on every machine whose Node lives somewhere else. The argument
  // list is fixed, and the only thing a caller influences is the connection string, which
  // assertLocal has already constrained to a local throwaway.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: {
      ...process.env,
      // The Prisma CLI reads DIRECT_URL through prisma.config.ts. Both are set so neither a
      // config change nor an inherited value can send this anywhere but the container.
      DATABASE_URL: TEST_DATABASE_URL,
      DIRECT_URL: TEST_DATABASE_URL,
    },
    stdio: 'pipe',
  });
};

/**
 * A client bound to the test database, for seeding and for reading state back.
 *
 * Built with the same `pg` driver adapter `PrismaService` uses, because that is how Prisma 7
 * takes a connection string — a `datasourceUrl` option would be ignored by a generated client
 * that expects an adapter.
 */
export const testPrisma = (): PrismaClient =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });

/**
 * Empties every table this suite writes to, in dependency order.
 *
 * Truncate rather than drop-and-migrate between tests: applying the migrations once per file
 * and clearing rows per test is the difference between a suite that runs in seconds and one
 * nobody waits for.
 */
export const resetDatabase = async (prisma: PrismaClient): Promise<void> => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "public"."sessions", "public"."mfa_recovery_codes", ' +
      '"public"."admin_audit_log", "public"."staff_invitations", "public"."email_verifications", ' +
      '"public"."password_resets", "public"."users" CASCADE',
  );
};

/**
 * Session advisory-lock key that serialises the suites sharing the test database. Arbitrary but
 * fixed; it must never be reused by another lock, in the suite or in the application.
 */
export const DATABASE_SUITE_LOCK_KEY = 7_301_900;

/**
 * How long a suite waits for another to release the database. Kept below the 120 s `beforeAll`
 * budget, so the bounded wait always fails first, with its own message.
 */
export const DATABASE_SUITE_LOCK_TIMEOUT_SECONDS = 100;

export const DATABASE_SUITE_LOCK_TIMEOUT_MESSAGE =
  `Timed out after ${DATABASE_SUITE_LOCK_TIMEOUT_SECONDS}s waiting for the database suite lock ` +
  `(pg_advisory_lock ${DATABASE_SUITE_LOCK_KEY}). Another database suite is still holding it; ` +
  'check for a hung test run against the test database.';

/** Held for a whole suite; releasing it lets the next database suite start. */
export interface DatabaseSuiteLock {
  release(): Promise<void>;
}

/**
 * Waits until no other suite is using the test database, then claims it.
 *
 * Every suite that touches the database clears it with `resetDatabase` before each test. Jest
 * runs suites in parallel workers, so two such suites would wipe each other's users, sessions
 * and audit rows mid-test. Call this first in `beforeAll` and release it in a `finally` in `afterAll`.
 *
 * A dedicated connection, not `testPrisma()`: a session-level advisory lock belongs to the one
 * connection that took it, and a pooled client may answer the unlock on a different one.
 */
export const acquireDatabaseSuiteLock = async (): Promise<DatabaseSuiteLock> => {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();

  try {
    // Bounded, so a stuck holder fails this suite with a clear message instead of the 120 s
    // beforeAll timeout, which would abandon the wait while it was still queued for the lock.
    await client.query(`SET lock_timeout = '${DATABASE_SUITE_LOCK_TIMEOUT_SECONDS}s'`);
    await client.query('SELECT pg_advisory_lock($1::bigint)', [DATABASE_SUITE_LOCK_KEY]);
  } catch (error) {
    // Ending the session cancels the queued request, so no orphaned acquisition ever takes the
    // lock later and blocks the next suite.
    await client.end();
    throw new Error(DATABASE_SUITE_LOCK_TIMEOUT_MESSAGE, { cause: error });
  }

  // Ending the session releases every session-level lock it holds.
  return { release: () => client.end() };
};

export interface SeedUserOptions {
  email: string;
  password: string;
  role?: UserRole;
  /** Defaults to verified: an unverified account is refused once its grace window passes. */
  emailVerified?: boolean;
  isActive?: boolean;
  /** A normalised number (`+8801XXXXXXXXX`) to store on the row. */
  phone?: string;
  /** Stamps `phoneVerifiedAt` with now. Ignored when no `phone` is given. */
  phoneVerified?: boolean;
}

/**
 * Writes a user who can actually sign in.
 *
 * The password is hashed with the **real** `PasswordHasher`, at the parameters the running app
 * will verify with. A fixture that wrote its own hash would prove only that the suite and
 * itself agree.
 */
export const seedVerifiedUser = async (
  prisma: PrismaClient,
  options: SeedUserOptions,
): Promise<User> => {
  // The stored format is self-describing, so a hash written at these parameters verifies
  // whatever the running app is configured with. They match the SCRYPT_* values the e2e
  // suite sets, so no login triggers a rehash write nobody asked about.
  const hasher = new PasswordHasher(SEED_SCRYPT_PARAMETERS);

  return prisma.user.create({
    data: {
      email: options.email.toLowerCase(),
      passwordHash: await hasher.hash(options.password),
      role: options.role ?? UserRole.CUSTOMER,
      emailVerifiedAt: (options.emailVerified ?? true) ? new Date() : null,
      isActive: options.isActive ?? true,
      phone: options.phone ?? null,
      phoneVerifiedAt: options.phone && options.phoneVerified ? new Date() : null,
    },
  });
};

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

/** Signs in through the real endpoint and returns the pair it issued. */
export const loginAs = async (
  app: INestApplication,
  email: string,
  password: string,
  deviceId: string,
): Promise<TokenPair> => {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .set('x-device-id', deviceId)
    .send({ email, password });

  if (response.status !== 200 || response.body.kind !== 'session') {
    throw new Error(
      `loginAs(${email}) expected a session, got ${response.status} ` +
        `${JSON.stringify(response.body)}`,
    );
  }

  return {
    accessToken: response.body.accessToken as string,
    refreshToken: response.body.refreshToken as string,
    expiresAt: response.body.expiresAt as string,
  };
};

/** The headers an authenticated request needs: both of them, on every call. */
export const authHeaders = (accessToken: string, deviceId: string): Record<string, string> => ({
  Authorization: `Bearer ${accessToken}`,
  'x-device-id': deviceId,
});

/** One email exactly as `EmailMessage` carried it, captured for a test to inspect. */
export type CapturedEmail = Pick<EmailMessage, 'to' | 'subject' | 'body'>;

/**
 * A fake `EmailSender` that records every message instead of sending it.
 *
 * Bound in place of the real provider via `overrideProvider(AuthTokens.EmailSender)` in the
 * identity suite, so the registration/verification journey can read the token and code a real
 * request would only ever see inside a real inbox — `POST /auth/register` never echoes either
 * one back in its response, by design (see `RegistrationService`).
 */
export class RecordingEmailSender implements EmailSender {
  readonly sent: CapturedEmail[] = [];

  send(message: EmailMessage): Promise<boolean> {
    this.sent.push({ to: message.to, subject: message.subject, body: message.body });
    return Promise.resolve(true);
  }

  /** Clears everything captured so far. Call between tests, the same way resetDatabase does. */
  reset(): void {
    this.sent.length = 0;
  }

  /** The most recently captured message sent to this address. Throws if there was none. */
  latestTo(email: string): CapturedEmail {
    const lowered = email.toLowerCase();
    const match = [...this.sent].reverse().find((sent) => sent.to.toLowerCase() === lowered);

    if (!match) {
      throw new Error(`No email was captured for ${email}`);
    }

    return match;
  }
}

/**
 * How long `waitForEmailTo` waits for a mail before failing the test. `forgot-password` answers
 * 202 before its mail is sent (the send runs detached, so latency cannot reveal which addresses
 * have accounts), so a test has to wait for the mail rather than read it straight after the 202.
 */
export const EMAIL_WAIT_TIMEOUT_MS = 5_000;

/** How often `waitForEmailTo` looks again. */
export const EMAIL_POLL_INTERVAL_MS = 10;

/**
 * How long a "nothing was sent" assertion waits first. Without it the assertion would run before
 * the detached work had a chance to send anything, and would pass whatever the code did. The
 * detached work is a few local queries and an in-memory send, so this is generous.
 */
export const EMAIL_SETTLE_MS = 300;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Counts captured messages to an address, case-insensitively. */
export const countEmailsTo = (sender: RecordingEmailSender, email: string): number =>
  sender.sent.filter((sent) => sent.to.toLowerCase() === email.toLowerCase()).length;

/**
 * Waits for a message to this address beyond the first `alreadySeen`, and returns the newest.
 * Pass the count from before the request, so a mail from an earlier request cannot satisfy it.
 */
export const waitForEmailTo = async (
  sender: RecordingEmailSender,
  email: string,
  alreadySeen = 0,
  timeoutMs = EMAIL_WAIT_TIMEOUT_MS,
): Promise<CapturedEmail> => {
  const deadline = Date.now() + timeoutMs;

  while (countEmailsTo(sender, email) <= alreadySeen) {
    if (Date.now() > deadline) {
      throw new Error(`No new email reached ${email} within ${timeoutMs} ms`);
    }
    await sleep(EMAIL_POLL_INTERVAL_MS);
  }

  return sender.latestTo(email);
};

/** Waits out `EMAIL_SETTLE_MS`, before asserting that nothing was sent. */
export const settleDetachedWork = (): Promise<void> => sleep(EMAIL_SETTLE_MS);

/**
 * Pulls the raw link token out of a verification email's body.
 *
 * `EmailVerificationService.issueFor` never returns the token in an HTTP response — a test can
 * only read it here, the same way a real recipient would read it out of their inbox.
 */
export const extractVerificationToken = (body: string): string => {
  const match = /token=([^\s&]+)/.exec(body);

  if (!match) {
    throw new Error(`No verification token found in email body:\n${body}`);
  }

  return match[1];
};

/** Pulls the 6-digit code out of an email's body: it stands alone on its line in every language. */
export const extractVerificationCode = (body: string): string => {
  const match = /^(\d{6})$/m.exec(body);

  if (!match) {
    throw new Error(`No verification code found in email body:\n${body}`);
  }

  return match[1];
};
