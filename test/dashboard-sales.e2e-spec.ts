import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { dhakaDate, dhakaMidnight, dhakaToday } from '../src/common/time/dhaka-clock';
import {
  Order,
  Prisma,
  PrismaClient,
  UserRole,
  Warehouse,
} from '../src/infra/prisma/prisma-client';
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
import { clearStore, seedStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-dashboard-sales-suite-signing-secret-32';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-dashboard-sales';
const PASSWORD = 'correct horse battery staple';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const minutesAgo = (minutes: number): Date => new Date(Date.now() - minutes * MINUTE_MS);
/** A clock time in Dhaka, `days` days from today. */
const dhakaTime = (days: number, hour: number): Date =>
  new Date(dhakaMidnight(dhakaToday(new Date())).getTime() + days * DAY_MS + hour * HOUR_MS);

/** The sales body, loosely: the assertions name what they need. */
interface SalesBody {
  orders: { current: number; previous: number; changePercent: number | null };
  cancellationRate: { current: number; previous: number };
  salesPoysha: { current: number; previous: number };
  averageOrderPoysha: { current: number };
  newCustomers: { current: number; previous: number };
  trend: { key: string; previousKey: string; orders: number; salesPoysha: number }[];
  payments: { method: string; orders: number; salesPoysha: number }[];
  hours: number[];
  areas: { district: string; upazila: string; orders: number }[];
}

/**
 * `GET /admin/dashboard/sales` over HTTP and a real database: what counts as a sale and for how
 * much, which Dhaka day it falls on, and who is shown money.
 */
describe('Dashboard sales (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let hub: Warehouse;
  let customerId: string;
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
    ({ hub } = await seedStore(prisma));
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    ({ id: customerId } = await seedVerifiedUser(prisma, {
      email: 'sales-buyer@barakahbazaar.com.bd',
      password: PASSWORD,
    }));
  });

  const signIn = async (role: UserRole): Promise<Record<string, string>> => {
    const email = `sales-${role.toLowerCase().replace('_', '-')}@barakahbazaar.com.bd`;
    await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
  };

  const get = (query: string, headers: Record<string, string>): request.Test =>
    request(app.getHttpServer()).get(`/api/v1/admin/dashboard/sales${query}`).set(headers);

  const sales = async (
    query: string,
    role: UserRole = UserRole.SUPER_ADMIN,
  ): Promise<SalesBody> => {
    const response = await get(query, await signIn(role));
    expect(response.status).toBe(200);
    return response.body as SalesBody;
  };

  const seedOrder = async (
    overrides: Partial<Prisma.OrderUncheckedCreateInput> = {},
  ): Promise<Order> => {
    orderCount += 1;
    return await prisma.order.create({
      data: {
        orderNumber: `BB-SALES-${orderCount}`,
        userId: customerId,
        warehouseId: hub.id,
        paymentMethod: 'CASH_ON_DELIVERY',
        recipientName: 'Rahim Uddin',
        phone: '+8801712345678',
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 12, Road 4',
        subtotalPoysha: 25_000n,
        totalPoysha: 25_000n,
        placedAt: minutesAgo(0),
        ...overrides,
      },
    });
  };

  it('counts real sales only: not cancelled, refunded or unpaid online orders', async () => {
    await seedOrder();
    await seedOrder({ paymentMethod: 'BKASH', paymentStatus: 'PAID', totalPoysha: 40_000n });
    await seedOrder({ status: 'CANCELLED' });
    await seedOrder({ status: 'REFUNDED' });
    await seedOrder({ status: 'DELIVERED', paymentStatus: 'REFUNDED' });
    await seedOrder({ paymentMethod: 'BKASH' });
    await seedOrder({ paymentMethod: 'SSLCOMMERZ' });
    await seedOrder({ paymentMethod: 'BKASH', paymentStatus: 'FAILED' });
    await seedOrder({ paymentMethod: 'BKASH', status: 'CANCELLED' });

    const body = await sales('?range=7d');

    expect(body.orders).toEqual({ current: 2, previous: 0, changePercent: null });
    expect(body.salesPoysha.current).toBe(65_000);
    expect(body.averageOrderPoysha.current).toBe(32_500);
    // Three of the five that were not online orders nobody paid.
    expect(body.cancellationRate.current).toBe(60);
    expect(body.payments).toEqual([
      { method: 'CASH_ON_DELIVERY', orders: 1, salesPoysha: 25_000 },
      { method: 'SSLCOMMERZ', orders: 0, salesPoysha: 0 },
      { method: 'BKASH', orders: 1, salesPoysha: 40_000 },
    ]);
    expect(body.hours.reduce((sum, orders) => sum + orders, 0)).toBe(2);
  });

  it('takes a partial refund off the day the order was placed', async () => {
    const placedAt = dhakaTime(-2, 12);
    const order = await seedOrder({ status: 'DELIVERED', paymentStatus: 'PAID', placedAt });
    await prisma.paymentTransaction.createMany({
      data: (['CHARGE', 'REFUND'] as const).map((direction) => ({
        orderId: order.id,
        method: 'CASH_ON_DELIVERY',
        direction,
        status: 'CAPTURED',
        amountPoysha: direction === 'CHARGE' ? 25_000n : 10_000n,
        capturedAt: new Date(),
      })),
    });

    const body = await sales('?range=7d');

    expect(body.salesPoysha.current).toBe(15_000);
    expect(body.payments[0].salesPoysha).toBe(15_000);
    expect(body.trend.filter((point) => point.salesPoysha > 0)).toEqual([
      expect.objectContaining({ key: dhakaDate(placedAt), orders: 1, salesPoysha: 15_000 }),
    ]);
  });

  it('puts an order placed at one in the morning on its Dhaka day and hour', async () => {
    const placedAt = dhakaTime(-1, 1);
    await seedOrder({ placedAt });
    // UTC still calls this moment the day before.
    expect(placedAt.toISOString().slice(0, 10)).not.toBe(dhakaDate(placedAt));

    const body = await sales('?range=7d');

    expect(body.trend.find((point) => point.orders === 1)?.key).toBe(dhakaDate(placedAt));
    expect(body.hours[1]).toBe(1);
  });

  it('compares with the period before, the same stretch moved back', async () => {
    await seedOrder({ placedAt: minutesAgo(1) });
    await seedOrder({ placedAt: dhakaTime(-6, 0) });
    await seedOrder({ placedAt: new Date(dhakaTime(-6, 0).getTime() - 1) });
    await seedOrder({ placedAt: new Date(Date.now() - 7 * DAY_MS + 5 * MINUTE_MS) });
    await seedOrder({ placedAt: dhakaTime(-13, 0) });
    await seedOrder({ placedAt: new Date(dhakaTime(-13, 0).getTime() - 1) });

    const body = await sales('?range=7d');

    // Left out: the moment before both stretches, and what came later on this day a week ago.
    expect(body.orders).toEqual({ current: 2, previous: 1, changePercent: 100 });
    expect(body.trend).toHaveLength(7);
    expect(body.trend[0]).toMatchObject({
      key: dhakaDate(dhakaTime(-6, 0)),
      previousKey: dhakaDate(dhakaTime(-13, 0)),
      orders: 1,
      previousOrders: 1,
    });
  });

  it('ranks the areas, eight at most', async () => {
    await seedOrder({ upazila: 'Dhanmondi' });
    await seedOrder({ upazila: 'Dhanmondi' });
    for (let index = 0; index < 9; index += 1) {
      await seedOrder({ district: 'Gazipur', upazila: `Area ${index}` });
    }

    const { areas } = await sales('');

    expect(areas).toHaveLength(8);
    expect(areas[0]).toEqual({ district: 'Dhaka', upazila: 'Dhanmondi', orders: 2 });
    expect(areas[1]).toEqual({ district: 'Gazipur', upazila: 'Area 0', orders: 1 });
  });

  it('counts the customers who joined, not the staff', async () => {
    await prisma.user.update({
      where: { id: customerId },
      data: { createdAt: new Date(Date.now() - 40 * DAY_MS) },
    });
    await seedVerifiedUser(prisma, { email: 'new@barakahbazaar.com.bd', password: PASSWORD });

    const body = await sales('');

    expect(body.newCustomers).toEqual({ current: 1, previous: 1, changePercent: 0 });
  });

  it('gives zeros, never NaN, on an empty database', async () => {
    const body = await sales('?range=today', UserRole.MARKETING);

    expect(body.orders).toEqual({ current: 0, previous: 0, changePercent: null });
    expect(body.averageOrderPoysha.current).toBe(0);
    expect(body.cancellationRate.current).toBe(0);
    expect(body.trend.length).toBeGreaterThanOrEqual(1);
    expect(body.hours).toEqual(Array(24).fill(0));
    expect(body.areas).toEqual([]);
  });

  it('sends operations the counts and no money at all', async () => {
    await seedOrder();

    const body = await sales('', UserRole.OPS);

    expect(body.orders.current).toBe(1);
    expect(body.payments[0]).toEqual({ method: 'CASH_ON_DELIVERY', orders: 1 });
    expect(JSON.stringify(body)).not.toMatch(/poysha|newCustomers/i);
  });

  it.each([UserRole.WAREHOUSE, UserRole.SUPPORT, UserRole.CUSTOMER])('refuses %s', async (role) => {
    expect((await get('', await signIn(role))).status).toBe(403);
  });

  it('refuses a caller who is not signed in, and a range it does not know', async () => {
    expect((await request(app.getHttpServer()).get('/api/v1/admin/dashboard/sales')).status).toBe(
      401,
    );
    const admin = await signIn(UserRole.SUPER_ADMIN);
    expect((await get('?range=365d', admin)).status).toBe(400);
    expect((await get('?range=today&range=7d', admin)).status).toBe(400);
  });
});
