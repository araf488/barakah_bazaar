import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  AdminAuditLog,
  Prisma,
  PrismaClient,
  User,
  UserRole,
} from '../src/infra/prisma/prisma-client';
import { AuthConstants } from '../src/modules/auth/auth.constants';
import {
  DATABASE_UNREACHABLE_MESSAGE,
  DatabaseSuiteLock,
  SEED_SCRYPT_PARAMETERS,
  TEST_DATABASE_URL,
  TokenPair,
  acquireDatabaseSuiteLock,
  applyMigrations,
  authHeaders,
  isTestDatabaseReachable,
  loginAs,
  resetDatabase,
  seedVerifiedUser,
  testPrisma,
} from './support/auth-fixtures';
import { clearStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.EMAIL_PROVIDER = 'noop';
// The tests switch staffMfaRequired back and forth and need each switch at once.
process.env.AUTH_SETTINGS_CACHE_SECONDS = '0';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-admin-accounts-suite-signing-secret-5151';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-admin-accounts';
const PASSWORD = 'correct horse battery staple';
const ROOT = 'accounts-root@barakahbazaar.com.bd';
const SECOND_ROOT = 'accounts-second-root@barakahbazaar.com.bd';
const SUPPORT = 'accounts-support@barakahbazaar.com.bd';
const OPS = 'accounts-ops@barakahbazaar.com.bd';
const CUSTOMER = 'accounts-customer@barakahbazaar.com.bd';
const STAFF_ONLY = 'Only a super admin can change a staff account.';
const LAST_SUPER_ADMIN =
  'This is the only super admin. Promote someone else before changing this account.';
const LOCK_WAIT_TIMEOUT_MS = 10_000;
const LOCK_POLL_MS = 25;

interface SignedIn {
  user: User;
  tokens: TokenPair;
  headers: Record<string, string>;
}

describe('Accounts administration (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;

  beforeAll(async () => {
    if (!(await isTestDatabaseReachable())) {
      throw new Error(DATABASE_UNREACHABLE_MESSAGE);
    }
    suiteLock = await acquireDatabaseSuiteLock();
    applyMigrations();
    prisma = testPrisma();

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    await app.listen(0);
  }, 120_000);

  afterAll(async () => {
    try {
      if (prisma) {
        await setStaffMfaRequired(true);
        await resetDatabase(prisma);
      }
      await app?.close();
      await prisma?.$disconnect();
    } finally {
      await suiteLock?.release();
    }
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await setStaffMfaRequired(false);
  });

  const setStaffMfaRequired = async (staffMfaRequired: boolean): Promise<void> => {
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, staffMfaRequired },
      update: { staffMfaRequired },
    });
  };

  const signedIn = async (email: string, role: UserRole): Promise<SignedIn> => {
    const user = await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return { user, tokens, headers: authHeaders(tokens.accessToken, DEVICE) };
  };

  const patch = (path: string, as: SignedIn, body: Record<string, unknown> = {}): request.Test =>
    request(app.getHttpServer()).patch(`/api/v1/admin/users/${path}`).set(as.headers).send(body);

  const post = (path: string, as: SignedIn, body: Record<string, unknown> = {}): request.Test =>
    request(app.getHttpServer()).post(`/api/v1/admin/${path}`).set(as.headers).send(body);

  const get = (path: string, as: SignedIn): request.Test =>
    request(app.getHttpServer()).get(`/api/v1/admin/${path}`).set(as.headers);

  const me = (as: SignedIn): request.Test =>
    request(app.getHttpServer()).get('/api/v1/auth/me').set(as.headers);

  const login = (email: string): request.Test =>
    request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('x-device-id', DEVICE)
      .send({ email, password: PASSWORD });

  const refresh = (as: SignedIn): request.Test =>
    request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('x-device-id', DEVICE)
      .send({ refreshToken: as.tokens.refreshToken });

  const stored = (id: string): Promise<User> => prisma.user.findUniqueOrThrow({ where: { id } });

  const auditRows = (action: string): Promise<AdminAuditLog[]> =>
    prisma.adminAuditLog.findMany({ where: { action } });

  /**
   * Holds the rows of `ids`, runs `send` until `waiters` statements are waiting for a lock, lets
   * `meanwhile` write, then releases. So both requests are past their checks before either writes.
   * Only waits for a row count: other suites wait too, for the advisory lock that lets one run.
   */
  const whileLocked = async <T>(
    ids: string[],
    waiters: number,
    send: () => Promise<T>,
    meanwhile: (tx: Prisma.TransactionClient) => Promise<unknown> = () => Promise.resolve(),
  ): Promise<T> => {
    let pending: Promise<T> | undefined;
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id::text = ANY(${ids}) ORDER BY id FOR UPDATE`;
        pending = send();
        const deadline = Date.now() + LOCK_WAIT_TIMEOUT_MS;
        for (;;) {
          const [{ count }] = await prisma.$queryRaw<{ count: number }[]>`
            SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event IN ('transactionid', 'tuple')`;
          if (count >= waiters) {
            break;
          }
          if (Date.now() > deadline) {
            throw new Error(`Only ${count} of ${waiters} statements reached the lock`);
          }
          await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
        }
        await meanwhile(tx);
      },
      { timeout: LOCK_WAIT_TIMEOUT_MS + 5_000 },
    );
    return pending as Promise<T>;
  };

  describe('a staff member keeps their own profile up to date', () => {
    const PHONE = '+8801712345678';
    const save = (as: SignedIn, body: Record<string, unknown>): request.Test =>
      request(app.getHttpServer()).put('/api/v1/admin/me').set(as.headers).send(body);

    it.each([
      UserRole.SUPER_ADMIN,
      UserRole.OPS,
      UserRole.WAREHOUSE,
      UserRole.MARKETING,
      UserRole.SUPPORT,
    ])('lets %s change their name and phone, on the record and still signed in', async (role) => {
      const staff = await signedIn(OPS, role);

      const saved = await save(staff, { fullName: ' Rahim Khan ', phone: '01712345678' });

      expect(saved.status).toBe(200);
      expect(saved.body).toMatchObject({ fullName: 'Rahim Khan', phone: PHONE, role });
      expect((await me(staff)).body).toEqual(saved.body);
      const [row, ...more] = await auditRows('staff.profile_updated');
      expect(more).toEqual([]);
      expect(row).toMatchObject({
        actorId: staff.user.id,
        entityId: staff.user.id,
        after: { fullName: 'Rahim Khan', phone: PHONE },
      });
    });

    it('never makes the number one to sign in with, even in place of a confirmed one', async () => {
      const staff = await signedIn(OPS, UserRole.OPS);
      await prisma.user.update({
        where: { id: staff.user.id },
        data: { phone: '+8801811111111', phoneVerifiedAt: new Date() },
      });

      const saved = await save(staff, { fullName: 'Rahim Khan', phone: PHONE });

      expect(saved.body.phoneVerified).toBe(false);
      expect((await stored(staff.user.id)).phoneVerifiedAt).toBeNull();
    });

    it('refuses a number another account has, changing nothing', async () => {
      const staff = await signedIn(OPS, UserRole.OPS);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);
      await prisma.user.update({ where: { id: customer.user.id }, data: { phone: PHONE } });

      const refused = await save(staff, { fullName: 'Rahim Khan', phone: PHONE });

      expect(refused.status).toBe(409);
      expect(refused.body.message).toBe('This number is already linked to another account.');
      expect(await stored(staff.user.id)).toMatchObject({
        fullName: staff.user.fullName,
        phone: null,
      });
      await expect(auditRows('staff.profile_updated')).resolves.toEqual([]);
    });

    it('refuses a role, an email and a malformed phone', async () => {
      const staff = await signedIn(OPS, UserRole.OPS);
      const body = { fullName: 'Rahim Khan', phone: null };

      expect((await save(staff, { ...body, role: 'SUPER_ADMIN' })).status).toBe(400);
      expect((await save(staff, { ...body, email: ROOT })).status).toBe(400);
      expect((await save(staff, { ...body, phone: '12345' })).status).toBe(400);
      expect(await stored(staff.user.id)).toMatchObject({ role: 'OPS', email: OPS });
    });

    it('is closed to customers and to anyone not signed in', async () => {
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);
      const body = { fullName: 'Rahim Khan', phone: null };

      expect((await save(customer, body)).status).toBe(403);
      const unsigned = await request(app.getHttpServer()).put('/api/v1/admin/me').send(body);
      expect(unsigned.status).toBe(401);
    });
  });

  describe('support acts on customers only', () => {
    it.each([UserRole.SUPER_ADMIN, UserRole.OPS])(
      'cannot disable or enable a %s account',
      async (role) => {
        const support = await signedIn(SUPPORT, UserRole.SUPPORT);
        await seedVerifiedUser(prisma, { email: ROOT, password: PASSWORD, role: 'SUPER_ADMIN' });
        const target = await seedVerifiedUser(prisma, { email: OPS, password: PASSWORD, role });

        const disabled = await patch(`${target.id}/disable`, support);

        expect(disabled.status).toBe(403);
        expect(disabled.body.message).toBe(STAFF_ONLY);
        expect((await stored(target.id)).isActive).toBe(true);

        await prisma.user.update({ where: { id: target.id }, data: { isActive: false } });
        expect((await patch(`${target.id}/enable`, support)).status).toBe(403);
        expect((await stored(target.id)).isActive).toBe(false);
      },
    );

    it('can disable and enable a customer', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);

      expect((await patch(`${customer.user.id}/disable`, support)).status).toBe(200);
      expect((await stored(customer.user.id)).isActive).toBe(false);
      expect((await patch(`${customer.user.id}/enable`, support)).status).toBe(200);
      expect((await stored(customer.user.id)).isActive).toBe(true);
    });

    it('is refused when the customer was made staff while the request was on its way', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      const target = await seedVerifiedUser(prisma, { email: CUSTOMER, password: PASSWORD });

      const response = await whileLocked(
        [target.id],
        1,
        async () => patch(`${target.id}/disable`, support),
        (tx) => tx.user.update({ where: { id: target.id }, data: { role: UserRole.OPS } }),
      );

      expect(response.status).toBe(403);
      expect((await stored(target.id)).isActive).toBe(true);
    });
  });

  describe('finding and reading accounts', () => {
    const NOT_SHOWN = 'Only a super admin can see staff accounts.';
    const found = (response: request.Response): string[] =>
      (response.body.items as { email: string }[]).map(({ email }) => email);

    /** Places orders straight in the table, one a day from 1 December, each a taka dearer. */
    const seedOrders = async (userId: string, count: number): Promise<void> => {
      const hub = await prisma.warehouse.create({
        data: {
          code: 'E2E-ACC',
          nameEn: 'Accounts Hub',
          division: 'Dhaka',
          district: 'Dhaka',
          upazila: 'Savar',
          addressLine: 'House 1, Road 1',
        },
      });
      await prisma.order.createMany({
        data: Array.from({ length: count }, (_, index) => ({
          orderNumber: `BB-E2E-${index + 1}`,
          userId,
          paymentMethod: 'CASH_ON_DELIVERY' as const,
          warehouseId: hub.id,
          recipientName: 'Rahim Uddin',
          phone: '+8801712345678',
          division: 'Dhaka',
          district: 'Dhaka',
          upazila: 'Savar',
          addressLine: 'House 12, Road 4',
          subtotalPoysha: 10_000n,
          totalPoysha: BigInt(10_000 + (index + 1) * 100),
          placedAt: new Date(Date.UTC(2026, 11, index + 1, 6)),
        })),
      });
    };

    afterEach(async () => {
      await clearStore(prisma);
    });

    it('shows SUPPORT customers only, and refuses it staff', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      await seedVerifiedUser(prisma, { email: CUSTOMER, password: PASSWORD });

      expect(found(await get('users', support))).toEqual([CUSTOMER]);
      expect(found(await get('users?search=accounts', support))).toEqual([CUSTOMER]);
      for (const asked of ['group=staff', 'role=SUPPORT']) {
        const refused = await get(`users?${asked}`, support);
        expect(refused.status).toBe(403);
        expect(refused.body.message).toBe(NOT_SHOWN);
      }
    });

    it('lets a super admin list everyone, customers or staff', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      await seedVerifiedUser(prisma, { email: CUSTOMER, password: PASSWORD });

      expect(found(await get('users', root))).toEqual([CUSTOMER, ROOT]);
      expect(found(await get('users?group=customer', root))).toEqual([CUSTOMER]);
      expect(found(await get('users?group=staff', root))).toEqual([ROOT]);
      expect((await get('users?group=everyone', root)).status).toBe(400);
    });

    it('finds a customer by their phone, however it is typed', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      await seedVerifiedUser(prisma, {
        email: CUSTOMER,
        password: PASSWORD,
        phone: '+8801712345678',
      });

      for (const typed of ['01712345678', '01712 345-678', '+8801712345678']) {
        const response = await get(`users?search=${encodeURIComponent(typed)}`, support);
        expect(found(response)).toEqual([CUSTOMER]);
      }
      expect(found(await get('users?search=01812345678', support))).toEqual([]);
    });

    it('reads one account with its sign-in state and none of its secrets', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      const customer = await seedVerifiedUser(prisma, {
        email: CUSTOMER,
        password: PASSWORD,
        emailVerified: false,
      });

      const response = await get(`users/${customer.id}`, support);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: customer.id,
        email: CUSTOMER,
        phone: null,
        fullName: null,
        role: 'CUSTOMER',
        isActive: true,
        lastSeenAt: null,
        createdAt: customer.createdAt.toISOString(),
        emailVerified: false,
        twoStepOn: false,
      });
    });

    it('says when they were last signed in', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);
      const { createdAt } = await prisma.session.findFirstOrThrow({
        where: { userId: customer.user.id },
      });
      const seen = async () =>
        (await get(`users/${customer.user.id}`, support)).body.lastSeenAt as string;

      expect(await seen()).toBe(createdAt.toISOString());

      const usedAt = new Date(createdAt.getTime() + 60_000);
      await prisma.session.updateMany({
        where: { userId: customer.user.id },
        data: { lastUsedAt: usedAt, revokedAt: usedAt },
      });
      expect(await seen()).toBe(usedAt.toISOString());
    });

    it('shows the last ten orders, newest first, with four fields each', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      const customer = await seedVerifiedUser(prisma, { email: CUSTOMER, password: PASSWORD });
      const other = await seedVerifiedUser(prisma, { email: OPS, password: PASSWORD });
      await seedOrders(customer.id, 11);

      const response = await get(`users/${customer.id}/orders`, support);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(10);
      expect(response.body[0]).toEqual({
        orderNumber: 'BB-E2E-11',
        status: 'PLACED',
        totalPoysha: 11_100,
        placedAt: '2026-12-11T06:00:00.000Z',
      });
      expect(response.body[9].orderNumber).toBe('BB-E2E-2');
      expect((await get(`users/${other.id}/orders`, support)).body).toEqual([]);
    });

    it.each(['', '/orders'])('guards users/:id%s', async (rest) => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const ops = await signedIn(OPS, UserRole.OPS);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);

      const staffAccount = await get(`users/${root.user.id}${rest}`, support);
      expect(staffAccount.status).toBe(403);
      expect(staffAccount.body.message).toBe(NOT_SHOWN);
      expect((await get(`users/${support.user.id}${rest}`, root)).status).toBe(200);

      const path = `users/${customer.user.id}${rest}`;
      expect((await get(path, ops)).status).toBe(403);
      expect((await get(path, customer)).status).toBe(403);
      expect((await request(app.getHttpServer()).get(`/api/v1/admin/${path}`)).status).toBe(401);

      expect((await get(`users/not-an-id${rest}`, support)).status).toBe(400);
      const missing = await get(`users/11111111-1111-4111-8111-111111111111${rest}`, support);
      expect(missing.status).toBe(404);
      expect(missing.body.message).toBe('User was not found.');
    });
  });

  describe('a change to an account ends its sessions', () => {
    it('gives a promoted customer no staff access from the session they already had', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);

      const changed = await patch(`${customer.user.id}/role`, root, { role: 'OPS' });

      expect(changed.status).toBe(200);
      const orders = await request(app.getHttpServer())
        .get('/api/v1/admin/orders')
        .set(customer.headers);
      expect(orders.status).toBe(401);
      expect((await refresh(customer)).status).toBe(401);
      expect((await auditRows('staff.role_changed'))[0].after).toMatchObject({
        role: 'OPS',
        sessionsEnded: 1,
      });
    });

    it('does not bring old sessions back when an account is enabled again', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);

      expect((await patch(`${customer.user.id}/disable`, root)).status).toBe(200);
      expect((await patch(`${customer.user.id}/enable`, root)).status).toBe(200);

      expect((await me(customer)).status).toBe(401);
      expect((await refresh(customer)).status).toBe(401);
      expect((await login(CUSTOMER)).status).toBe(200);
    });

    it('ends sessions left over from an account disabled before this rule existed', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);
      await prisma.user.update({ where: { id: customer.user.id }, data: { isActive: false } });

      expect((await patch(`${customer.user.id}/enable`, root)).status).toBe(200);

      expect((await me(customer)).status).toBe(401);
    });

    it("leaves everyone else's sessions alone", async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const ops = await signedIn(OPS, UserRole.OPS);
      const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);

      await patch(`${customer.user.id}/disable`, root);

      expect((await me(root)).status).toBe(200);
      expect((await me(ops)).status).toBe(200);
    });
  });

  describe('the last super admin', () => {
    it.each([
      ['disable each other', 'disable', {}],
      ['demote each other', 'role', { role: 'OPS' }],
    ])('one always remains when two %s at once', async (_name, action, body) => {
      const first = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const second = await signedIn(SECOND_ROOT, UserRole.SUPER_ADMIN);

      const responses = await whileLocked([first.user.id, second.user.id], 2, () =>
        Promise.all([
          patch(`${second.user.id}/${action}`, first, body),
          patch(`${first.user.id}/${action}`, second, body),
        ]),
      );

      expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
      expect(responses.find(({ status }) => status === 409)?.body.message).toBe(LAST_SUPER_ADMIN);
      await expect(
        prisma.user.count({ where: { role: UserRole.SUPER_ADMIN, isActive: true } }),
      ).resolves.toBe(1);
    });
  });

  describe('two-step reset and sign out', () => {
    const enrol = async (id: string): Promise<void> => {
      await prisma.user.update({
        where: { id },
        data: {
          totpSecretEncrypted: 'ciphertext',
          totpEnabledAt: new Date(),
          totpLastUsedStep: 5,
          totpFailedAttempts: 3,
          totpFirstFailedAt: new Date(),
          totpLockedUntil: new Date(Date.now() + 60_000),
        },
      });
      await prisma.mfaRecoveryCode.create({ data: { userId: id, codeHash: 'hash' } });
    };

    it('lets a locked-out staff member set two-step sign-in up again', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const ops = await signedIn(OPS, UserRole.OPS);
      await enrol(ops.user.id);
      await setStaffMfaRequired(true);
      expect((await login(OPS)).body.kind).toBe('mfa');

      const response = await post(`users/${ops.user.id}/two-step/reset`, root);

      expect(response.status).toBe(200);
      expect(response.body.id).toBe(ops.user.id);
      expect(await stored(ops.user.id)).toMatchObject({
        totpSecretEncrypted: null,
        totpEnabledAt: null,
        totpLastUsedStep: null,
        totpFailedAttempts: 0,
        totpFirstFailedAt: null,
        totpLockedUntil: null,
      });
      await expect(prisma.mfaRecoveryCode.count({ where: { userId: ops.user.id } })).resolves.toBe(
        0,
      );
      expect((await me(ops)).status).toBe(401);
      expect((await login(OPS)).body.kind).toBe('enrolment');

      const rows = await auditRows('staff.two_step_reset');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ actorId: root.user.id, entityId: ops.user.id });
      expect(JSON.stringify(rows[0])).not.toContain('ciphertext');
    });

    it('signs a staff member out everywhere and records it', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const ops = await signedIn(OPS, UserRole.OPS);

      const response = await post(`users/${ops.user.id}/sign-out`, root);

      expect(response.status).toBe(200);
      expect((await me(ops)).status).toBe(401);
      expect((await login(OPS)).status).toBe(200);
      expect((await auditRows('staff.signed_out'))[0]).toMatchObject({
        actorId: root.user.id,
        entityId: ops.user.id,
        after: { sessionsEnded: 1 },
      });
    });

    it.each(['two-step/reset', 'sign-out'])('refuses %s to other roles', async (path) => {
      const ops = await signedIn(OPS, UserRole.OPS);
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);

      expect((await post(`users/${ops.user.id}/${path}`, support)).status).toBe(403);
      expect((await post(`users/${support.user.id}/${path}`, ops)).status).toBe(403);
      await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${ops.user.id}/${path}`)
        .expect(401);
      expect((await me(ops)).status).toBe(200);
    });

    it.each(['two-step/reset', 'sign-out'])(
      'refuses %s on your own, an unknown and a customer account',
      async (path) => {
        const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
        const customer = await signedIn(CUSTOMER, UserRole.CUSTOMER);

        expect((await post(`users/${root.user.id}/${path}`, root)).status).toBe(403);
        expect(
          (await post(`users/00000000-0000-4000-8000-000000000000/${path}`, root)).status,
        ).toBe(404);
        expect((await post(`users/not-an-id/${path}`, root)).status).toBe(400);
        const refused = await post(`users/${customer.user.id}/${path}`, root);
        expect(refused.status).toBe(409);
        expect(refused.body.message).toBe('This is a customer account, not a staff account.');
        expect((await me(customer)).status).toBe(200);
      },
    );

    it('says so when there is no two-step sign-in to reset', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const ops = await signedIn(OPS, UserRole.OPS);

      const response = await post(`users/${ops.user.id}/two-step/reset`, root);

      expect(response.status).toBe(409);
      expect(response.body.message).toBe('This person has not set up two-step sign-in.');
      expect((await me(ops)).status).toBe(200);
    });
  });

  describe('while email is off', () => {
    it('does not claim that the set-your-password email was sent', async () => {
      const support = await signedIn(SUPPORT, UserRole.SUPPORT);

      const response = await post('users', support, { email: CUSTOMER, fullName: 'Aisha Rahman' });

      expect(response.status).toBe(201);
      expect(response.body.passwordSetupEmailQueued).toBe(false);
    });

    it('does not claim that the invitation email was sent, and hands over the link token', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);

      const response = await post('staff/invitations', root, { email: OPS, role: 'OPS' });

      expect(response.status).toBe(201);
      expect(response.body.emailSent).toBe(false);
      expect(response.body.token).toEqual(expect.any(String));
    });
  });

  describe('the list of invitations', () => {
    it('names who sent each, and never carries the link token or its hash', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);
      const { email } = await prisma.user.update({
        where: { id: root.user.id },
        data: { fullName: null },
      });
      const sent = await post('staff/invitations', root, { email: OPS, role: 'OPS' });
      const row = await prisma.staffInvitation.findUniqueOrThrow({
        where: { id: sent.body.invitation.id },
      });

      const unnamed = await get('staff/invitations?status=PENDING', root);
      await prisma.user.update({ where: { id: root.user.id }, data: { fullName: 'Nadia Islam' } });
      const named = await get('staff/invitations', root);

      expect(unnamed.status).toBe(200);
      expect(unnamed.body.items[0].invitedByName).toBe(email);
      expect(named.body.items).toEqual([
        {
          id: row.id,
          email: OPS,
          role: 'OPS',
          status: 'PENDING',
          isExpired: false,
          expiresAt: row.expiresAt.toISOString(),
          invitedBy: root.user.id,
          invitedByName: 'Nadia Islam',
          acceptedAt: null,
          revokedAt: null,
          createdAt: row.createdAt.toISOString(),
        },
      ]);
    });

    it('holds at most 50 to a page', async () => {
      const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);

      await expect(get('staff/invitations?pageSize=50', root)).resolves.toMatchObject({
        status: 200,
      });
      await expect(get('staff/invitations?pageSize=51', root)).resolves.toMatchObject({
        status: 400,
      });
    });
  });

  it('refuses to invite a customer', async () => {
    const root = await signedIn(ROOT, UserRole.SUPER_ADMIN);

    const response = await post('staff/invitations', root, { email: OPS, role: 'CUSTOMER' });

    expect(response.status).toBe(400);
    await expect(prisma.staffInvitation.count()).resolves.toBe(0);
  });
});
