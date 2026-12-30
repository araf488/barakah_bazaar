import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  OrderStatus,
  Prisma,
  PrismaClient,
  ProductVariant,
  User,
  UserRole,
  Warehouse,
} from '../src/infra/prisma/prisma-client';
import { resolvePeriod } from '../src/modules/dashboard/period';
import { ActivityKinds } from '../src/modules/dashboard/team/team.constants';
import {
  ActivityPageDto,
  StaffReportDto,
  TeamMemberDto,
} from '../src/modules/dashboard/team/team.dto';
import { AuthConstants } from '../src/modules/auth/auth.constants';
import {
  DATABASE_UNREACHABLE_MESSAGE,
  DatabaseSuiteLock,
  SEED_SCRYPT_PARAMETERS,
  TEST_DATABASE_URL,
  acquireDatabaseSuiteLock,
  applyMigrations,
  authHeaders,
  isTestDatabaseReachable,
  loginAs,
  resetDatabase,
  seedVerifiedUser,
  testPrisma,
} from './support/auth-fixtures';
import { clearStore, placeOrder, seedStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-dashboard-team-suite-signing-secret';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-dashboard-team';
const PASSWORD = 'correct horse battery staple';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const minutesAgo = (minutes: number): Date => new Date(Date.now() - minutes * MINUTE_MS);
const daysAgo = (days: number): Date => new Date(Date.now() - days * DAY_MS);

/**
 * The staff sections over HTTP and a real database: who counts as active, how fast orders move,
 * what the security counts cover, and a feed that shows every row exactly once.
 */
describe('Dashboard team (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let hub: Warehouse;
  let variant: ProductVariant;
  let customer: User;
  let owner: User;
  let ops: User;
  let orderCount = 0;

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
        await resetDatabase(prisma);
        await clearStore(prisma);
      }
      await app?.close();
      await prisma?.$disconnect();
    } finally {
      await suiteLock?.release();
    }
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await clearStore(prisma);
    ({ hub, variant } = await seedStore(prisma));
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    customer = await seedVerifiedUser(prisma, {
      email: 'team-buyer@barakahbazaar.com.bd',
      password: PASSWORD,
    });
    owner = await seedStaff('owner', UserRole.SUPER_ADMIN);
    ops = await seedStaff('ops', UserRole.OPS);
  });

  const seedStaff = async (name: string, role: UserRole): Promise<User> =>
    await seedVerifiedUser(prisma, {
      email: `team-${name}@barakahbazaar.com.bd`,
      password: PASSWORD,
      role,
    });

  const signIn = async (user: User): Promise<Record<string, string>> => {
    const tokens = await loginAs(app, user.email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
  };

  const get = (path: string, headers: Record<string, string>): request.Test =>
    request(app.getHttpServer()).get(`/api/v1/admin/dashboard/${path}`).set(headers);

  const readStaff = async (range = '7d'): Promise<StaffReportDto> => {
    const response = await get(`staff?range=${range}`, await signIn(owner));
    expect(response.status).toBe(200);
    return response.body as StaffReportDto;
  };

  const member = (report: StaffReportDto, user: User): TeamMemberDto => {
    const found = report.team.find(({ id }) => id === user.id);
    if (!found) {
      throw new Error(`${user.email} is not in the team`);
    }
    return found;
  };

  const seedSession = async (
    user: User,
    overrides: Partial<Prisma.SessionUncheckedCreateInput> = {},
  ): Promise<void> => {
    const id = randomUUID();
    await prisma.session.create({
      data: {
        id,
        userId: user.id,
        refreshTokenHash: id,
        deviceId: id,
        expiresAt: daysAgo(-7),
        absoluteExpiresAt: daysAgo(-30),
        ...overrides,
      },
    });
  };

  const seedAudit = async (
    actor: User,
    action: string,
    overrides: Partial<Prisma.AdminAuditLogUncheckedCreateInput> = {},
  ): Promise<void> => {
    await prisma.adminAuditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action,
        entityType: 'Session',
        ...overrides,
      },
    });
  };

  type Step = [toStatus: OrderStatus, minutesAgo: number, actor: User | null];

  /** An order with the history given, oldest step first. Its own status does not matter here. */
  const seedOrder = async (...steps: Step[]): Promise<{ id: string; orderNumber: string }> => {
    orderCount += 1;
    return await prisma.order.create({
      data: {
        orderNumber: `BB-TEAM-${orderCount}`,
        userId: customer.id,
        warehouseId: hub.id,
        paymentMethod: 'CASH_ON_DELIVERY',
        recipientName: 'Rahim Uddin',
        phone: '+8801712345678',
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 12, Road 4',
        subtotalPoysha: 15_000n,
        totalPoysha: 15_000n,
        events: {
          create: steps.map(([toStatus, minutes, actor], index) => ({
            fromStatus: steps[index - 1]?.[0] ?? null,
            toStatus,
            actorId: actor?.id ?? null,
            createdAt: minutesAgo(minutes),
          })),
        },
      },
    });
  };

  const seedMovement = async (
    actor: User | null,
    overrides: Partial<Prisma.StockMovementUncheckedCreateInput> = {},
  ): Promise<void> => {
    await prisma.stockMovement.create({
      data: {
        warehouseId: hub.id,
        variantId: variant.id,
        delta: 40,
        reason: 'RECEIPT',
        actorId: actor?.id ?? null,
        ...overrides,
      },
    });
  };

  describe('GET staff', () => {
    it('lists working staff only, whoever was active last first, "never" at the end', async () => {
      await seedStaff('never', UserRole.SUPPORT);
      const left = await seedStaff('left', UserRole.OPS);
      await prisma.user.update({ where: { id: left.id }, data: { isActive: false } });
      await prisma.user.update({
        where: { id: ops.id },
        data: { fullName: 'Rahim Uddin', totpEnabledAt: daysAgo(3) },
      });
      await seedSession(ops, { createdAt: daysAgo(3), lastUsedAt: minutesAgo(60) });
      await seedSession(customer, { lastUsedAt: minutesAgo(1) });

      const { team } = await readStaff();

      expect(
        team.map(({ name, role, mfaEnabled, activeNow }) => [name, role, mfaEnabled, activeNow]),
      ).toEqual([
        ['team-owner@barakahbazaar.com.bd', 'SUPER_ADMIN', false, true],
        ['Rahim Uddin', 'OPS', true, false],
        ['team-never@barakahbazaar.com.bd', 'SUPPORT', false, false],
      ]);
      expect(team[2].lastActiveAt).toBeNull();
    });

    it('takes a session that was never used from when it was made', async () => {
      await seedSession(ops, { createdAt: minutesAgo(2), lastUsedAt: null });

      expect(member(await readStaff(), ops).activeNow).toBe(true);
    });

    it('does not call a revoked session active, but remembers when it was used', async () => {
      const lastUsedAt = minutesAgo(2);
      await seedSession(ops, { lastUsedAt, revokedAt: minutesAgo(1) });
      await seedSession(ops, { createdAt: daysAgo(2), lastUsedAt: daysAgo(1) });

      expect(member(await readStaff(), ops)).toMatchObject({
        activeNow: false,
        lastActiveAt: lastUsedAt.toISOString(),
      });
    });

    it('falls back on the last sign-in once the sessions are deleted', async () => {
      const createdAt = daysAgo(40);
      await seedAudit(ops, 'auth.login', { createdAt: daysAgo(60) });
      await seedAudit(ops, 'auth.login', { createdAt });
      await seedAudit(ops, 'auth.login_failed', { createdAt: daysAgo(2) });

      expect(member(await readStaff(), ops)).toMatchObject({
        activeNow: false,
        lastActiveAt: createdAt.toISOString(),
      });
    });

    it('counts what each person did since midnight in Dhaka, signing in left out', async () => {
      const midnight = resolvePeriod('today', new Date()).from;
      const before = new Date(midnight.getTime() - 1);
      await seedAudit(ops, 'payment.cash_collected', { createdAt: midnight });
      await seedAudit(ops, 'payment.cash_collected', { createdAt: before });
      await seedAudit(ops, 'review.published');
      await seedAudit(ops, 'review.rejected');
      await seedAudit(ops, 'auth.logout');
      await seedMovement(ops);
      await seedMovement(ops, { createdAt: before });
      await seedMovement(null);
      await seedOrder(['PLACED', 0, null], ['CONFIRMED', 0, ops], ['PICKING', 0, ops]);

      const report = await readStaff();

      const idle = { payments: 0, catalog: 0, promotions: 0, reviews: 0, stock: 0, other: 0 };
      expect(member(report, ops).today).toEqual({
        ...idle,
        orders: 2,
        payments: 1,
        reviews: 2,
        stock: 1,
      });
      expect(member(report, owner).today).toEqual({ ...idle, orders: 0 });
    });

    it('takes the median wait of the steps staff took, picking included', async () => {
      await seedOrder(['PLACED', 500, null], ['CONFIRMED', 490, ops]);
      await seedOrder(
        ['PLACED', 500, null],
        ['CONFIRMED', 480, ops],
        // Paid online after it was confirmed: staff have had it since 480.
        ['CONFIRMED', 450, null],
        ['PICKING', 400, ops],
        ['DISPATCHED', 390, owner],
      );
      await seedOrder(['PLACED', 500, null], ['CONFIRMED', 200, ops]);
      // Paid by bKash: confirmed by the payment, dispatched by staff.
      await seedOrder(
        ['PLACED', 500, null],
        ['CONFIRMED', 499, null],
        ['PICKING', 480, ops],
        ['DISPATCHED', 469, ops],
      );
      // Switched to cash ten minutes before staff confirmed it.
      await seedOrder(['PLACED', 500, null], ['PLACED', 130, customer], ['CONFIRMED', 120, ops]);

      const { speed } = await readStaff();

      // Confirmed after 10, 10, 20 and 300 minutes; dispatched after 30 and 90.
      expect(speed).toEqual({
        confirmMinutes: 15,
        dispatchMinutes: 60,
        perStaff: [
          { id: ops.id, name: ops.email, confirmed: 4, dispatched: 1 },
          { id: owner.id, name: owner.email, confirmed: 0, dispatched: 1 },
        ],
      });
    });

    it('measures speed over the range asked for', async () => {
      const day = 24 * 60;
      await seedOrder(['PLACED', 12 * day + 30, null], ['CONFIRMED', 12 * day, ops]);

      expect((await readStaff('7d')).speed).toEqual({
        confirmMinutes: null,
        dispatchMinutes: null,
        perStaff: [],
      });
      expect((await readStaff('30d')).speed).toMatchObject({
        confirmMinutes: 30,
        perStaff: [{ confirmed: 1 }],
      });
    });

    it('counts a week of security events whatever the range, and invitations still open', async () => {
      const headers = await signIn(owner);
      await prisma.adminAuditLog.deleteMany();
      await seedAudit(ops, 'auth.login_failed');
      await seedAudit(ops, 'auth.login_failed', { createdAt: daysAgo(5) });
      await seedAudit(ops, 'auth.login_failed', { createdAt: daysAgo(9) });
      await seedAudit(ops, 'auth.mfa_failed');
      await seedAudit(ops, 'auth.new_device');
      await seedAudit(owner, 'auth.staff_mfa_disabled');
      await seedAudit(owner, 'auth.settings_updated');
      await seedAudit(owner, 'auth.login');
      const invitation = { role: UserRole.OPS, expiresAt: daysAgo(-1), invitedBy: owner.id };
      await prisma.staffInvitation.createMany({
        data: [
          { ...invitation, email: 'open@barakahbazaar.com.bd', tokenHash: 'a' },
          { ...invitation, email: 'boot@barakahbazaar.com.bd', tokenHash: 'b', invitedBy: null },
          {
            ...invitation,
            email: 'late@barakahbazaar.com.bd',
            tokenHash: 'c',
            expiresAt: daysAgo(1),
          },
          {
            ...invitation,
            email: 'revoked@barakahbazaar.com.bd',
            tokenHash: 'd',
            status: 'REVOKED',
            revokedAt: daysAgo(0),
            revokedBy: owner.id,
          },
        ],
      });

      for (const range of ['today', '90d']) {
        const { body } = await get(`staff?range=${range}`, headers);
        expect((body as StaffReportDto).security).toEqual({
          failedSignIns: 2,
          failedMfa: 1,
          newDevices: 1,
          mfaTurnedOff: 1,
          settingsChanged: 1,
          openInvitations: 2,
        });
      }
    });
  });

  describe('GET staff/feed', () => {
    let headers: Record<string, string>;

    /** Signing in writes rows of its own, which every case here would have to step around. */
    beforeEach(async () => {
      headers = await signIn(owner);
      await prisma.adminAuditLog.deleteMany();
    });

    const readFeed = async (query = ''): Promise<ActivityPageDto> => {
      const response = await get(`staff/feed?${query}`, headers);
      expect(response.status).toBe(200);
      return response.body as ActivityPageDto;
    };

    it('merges the three tables, newest first, and names what was acted on', async () => {
      const order = await seedOrder(['PLACED', 60, null], ['CONFIRMED', 50, ops]);
      await seedMovement(ops, { createdAt: minutesAgo(40), delta: -3, reason: 'DAMAGE' });
      await seedAudit(ops, 'payment.cash_collected', {
        createdAt: minutesAgo(30),
        entityType: 'PaymentTransaction',
        entityId: randomUUID(),
        after: { orderId: order.id },
      });
      await seedAudit(owner, 'payment.refund_claim_resolved', {
        createdAt: minutesAgo(25),
        entityType: 'PaymentTransaction',
        entityId: randomUUID(),
        before: { orderId: order.id },
      });
      await seedAudit(owner, 'product.updated', {
        createdAt: minutesAgo(20),
        entityType: 'Product',
        entityId: variant.productId,
      });
      await seedAudit(owner, 'product_image.removed', {
        createdAt: minutesAgo(15),
        entityType: 'ProductImage',
        entityId: randomUUID(),
        before: { productId: variant.productId },
      });
      await seedAudit(owner, 'auth.login', { createdAt: minutesAgo(10), entityId: randomUUID() });

      const { items, nextCursor } = await readFeed();

      expect(nextCursor).toBeNull();
      expect(
        items.map((item) => [
          item.source,
          item.actorName,
          item.action,
          item.targetType,
          item.targetId,
          item.targetLabel,
          item.quantity,
        ]),
      ).toEqual([
        ['audit', owner.email, 'auth.login', 'Session', expect.any(String), null, null],
        [
          'audit',
          owner.email,
          'product_image.removed',
          'Product',
          variant.productId,
          'bKash Product',
          null,
        ],
        [
          'audit',
          owner.email,
          'product.updated',
          'Product',
          variant.productId,
          'bKash Product',
          null,
        ],
        [
          'audit',
          owner.email,
          'payment.refund_claim_resolved',
          'Order',
          order.id,
          order.orderNumber,
          null,
        ],
        ['audit', ops.email, 'payment.cash_collected', 'Order', order.id, order.orderNumber, null],
        [
          'stock',
          ops.email,
          'stock.damage',
          'Product',
          variant.productId,
          'bKash Product, 1 kg',
          -3,
        ],
        ['order', ops.email, 'order.confirmed', 'Order', order.id, order.orderNumber, null],
      ]);
    });

    it('leaves out what customers and the system did', async () => {
      await seedOrder(['PLACED', 60, null], ['CONFIRMED', 50, null], ['CANCELLED', 40, customer]);
      await seedMovement(null);

      expect(await readFeed()).toEqual({ items: [], nextCursor: null });
    });

    it('keeps what someone did for customers after they stop being staff', async () => {
      const order = await seedOrder(['PLACED', 60, null], ['CONFIRMED', 50, ops]);
      await prisma.user.update({ where: { id: ops.id }, data: { role: UserRole.CUSTOMER } });

      expect((await readFeed()).items).toMatchObject([
        { action: 'order.confirmed', targetId: order.id },
      ]);
    });

    it('pages through rows that share a millisecond without losing or repeating one', async () => {
      const createdAt = minutesAgo(30);
      await seedAudit(ops, 'product.updated', { createdAt });
      await seedAudit(ops, 'product.updated', { createdAt });
      // In neither order of id, so that reading them as they were written loses some.
      for (const digit of [3, 1, 5, 2, 4]) {
        await seedMovement(ops, { createdAt, id: `00000000-0000-4000-8000-00000000000${digit}` });
      }
      const { id: orderId } = await seedOrder(['PLACED', 60, null]);
      await prisma.orderEvent.create({
        data: { orderId, toStatus: 'CONFIRMED', actorId: ops.id, createdAt },
      });
      await seedAudit(ops, 'review.published', { createdAt: minutesAgo(40) });

      for (const limit of [1, 2, 4]) {
        const seen: string[] = [];
        let query: string | null = `limit=${limit}`;
        while (query !== null && seen.length < 20) {
          const page: ActivityPageDto = await readFeed(query);
          expect(page.items.length).toBeGreaterThan(0);
          seen.push(...page.items.map(({ id }) => id));
          query = page.nextCursor && `limit=${limit}&cursor=${page.nextCursor}`;
        }
        expect([limit, seen.length, new Set(seen).size]).toEqual([limit, 9, 9]);
      }
    });

    it('stays in place when newer rows arrive between two pages', async () => {
      await seedAudit(ops, 'product.created', { createdAt: minutesAgo(30) });
      await seedAudit(ops, 'product.updated', { createdAt: minutesAgo(20) });
      const { nextCursor } = await readFeed('limit=1');
      await seedAudit(ops, 'product.published', { createdAt: minutesAgo(1) });

      const { items } = await readFeed(`limit=1&cursor=${nextCursor}`);

      expect(items.map(({ action }) => action)).toEqual(['product.created']);
    });

    it('narrows to one kind, and the kinds share out every row between them', async () => {
      await seedOrder(['PLACED', 60, null], ['DISPATCHED', 50, ops]);
      await seedMovement(ops);
      await seedAudit(ops, 'warehouse.created');
      await seedAudit(ops, 'payment.refunded');
      await seedAudit(ops, 'variant.updated');
      await seedAudit(ops, 'promotion.created');
      await seedAudit(ops, 'review.rejected');
      await seedAudit(ops, 'staff.invited');
      await seedAudit(ops, 'auth.new_device');

      const byKind: Record<string, string[]> = {};
      for (const kind of ActivityKinds) {
        const { items } = await readFeed(`kind=${kind}`);
        byKind[kind] = items.map(({ action }) => action).sort((a, b) => a.localeCompare(b));
      }

      expect(byKind).toEqual({
        orders: ['order.dispatched'],
        payments: ['payment.refunded'],
        catalog: ['variant.updated'],
        promotions: ['promotion.created'],
        reviews: ['review.rejected'],
        stock: ['stock.receipt', 'warehouse.created'],
        staff: ['staff.invited'],
        'sign-in': ['auth.new_device'],
      });
      expect((await readFeed()).items).toHaveLength(9);
    });

    it('narrows to one person, in all three tables, and together with a kind', async () => {
      for (const actor of [ops, owner]) {
        await seedOrder(['PLACED', 60, null], ['CONFIRMED', 50, actor]);
        await seedMovement(actor);
        await seedAudit(actor, 'review.published');
      }

      const theirs = await readFeed(`actorId=${ops.id}`);
      expect(theirs.items.map(({ actorId }) => actorId)).toEqual([ops.id, ops.id, ops.id]);
      expect((await readFeed(`actorId=${ops.id}&kind=orders`)).items).toHaveLength(1);
    });

    it('shows what a real status change and a real stock receipt wrote', async () => {
      const buyer = await loginAs(app, customer.email, PASSWORD, DEVICE);
      const order = await placeOrder(
        app,
        { accessToken: buyer.accessToken, deviceId: DEVICE },
        { variantId: variant.id, quantity: 1 },
        'CASH_ON_DELIVERY',
      );
      const opsHeaders = await signIn(ops);
      const moved = await request(app.getHttpServer())
        .patch(`/api/v1/admin/orders/${order.id}/status`)
        .set(opsHeaders)
        .send({ status: 'CONFIRMED' });
      expect(moved.status).toBe(200);
      const keeper = await seedStaff('keeper', UserRole.WAREHOUSE);
      const received = await request(app.getHttpServer())
        .post('/api/v1/admin/inventory/receipts')
        .set(await signIn(keeper))
        .send({ warehouseId: hub.id, variantId: variant.id, quantity: 7 });
      expect([received.status, received.body.message]).toEqual([201, undefined]);

      const { items } = await readFeed();

      expect(
        items
          .filter(({ source }) => source !== 'audit')
          .map(({ actorId, action, targetLabel, quantity }) => [
            actorId,
            action,
            targetLabel,
            quantity,
          ]),
      ).toEqual([
        [keeper.id, 'stock.receipt', 'bKash Product, 1 kg', 7],
        [ops.id, 'order.confirmed', order.orderNumber, null],
      ]);
      const signIns = await readFeed(`actorId=${keeper.id}&kind=sign-in`);
      expect(signIns.items.map(({ action }) => action)).toContain('auth.login');
    });

    it('answers 400 to a cursor, a kind, a person or a limit it does not know', async () => {
      for (const query of ['cursor=made-up', 'kind=everything', 'actorId=rahim', 'limit=51']) {
        expect([query, (await get(`staff/feed?${query}`, headers)).status]).toEqual([query, 400]);
      }
    });
  });

  it('answers the owner only, signed in, for a range it knows', async () => {
    const people = [owner, ops, customer];
    people.push(await seedStaff('marketing', UserRole.MARKETING));
    people.push(await seedStaff('support', UserRole.SUPPORT));
    people.push(await seedStaff('warehouse', UserRole.WAREHOUSE));
    for (const user of people) {
      const headers = await signIn(user);
      for (const path of ['staff', 'staff/feed']) {
        const { status } = await get(path, headers);
        expect([user.role, path, status]).toEqual([
          user.role,
          path,
          user.role === UserRole.SUPER_ADMIN ? 200 : 403,
        ]);
      }
    }
    expect((await get('staff', {})).status).toBe(401);
    expect((await get('staff/feed', {})).status).toBe(401);
    expect((await get('staff?range=365d', await signIn(owner))).status).toBe(400);
  });
});
