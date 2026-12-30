import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaClient, UserRole } from '../src/infra/prisma/prisma-client';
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
process.env.JWT_SECRET = 'e2e-admin-orders-suite-signing-secret-32c';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-admin-orders';
const PASSWORD = 'correct horse battery staple';
const CUSTOMER_EMAIL = 'admin-orders-customer@barakahbazaar.com.bd';
const STRANGER_ORDER = '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c';

/**
 * The staff order routes through the real pipeline: who may call them, the search against
 * Postgres (case-insensitive number and name, phone written the local way), and the detail
 * with its history. Staff sign in straight to a session: MFA belongs to the identity suite.
 */
describe('Admin order routes (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;

  const signIn = async (email: string, role: UserRole): Promise<Record<string, string>> => {
    await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
  };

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
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
  });

  /** One placed order for a customer; the order number is BB-<date>-<seq>. */
  const placedOrder = async () => {
    const { variant } = await seedStore(prisma);
    await seedVerifiedUser(prisma, { email: CUSTOMER_EMAIL, password: PASSWORD });
    const tokens = await loginAs(app, CUSTOMER_EMAIL, PASSWORD, DEVICE);
    return placeOrder(
      app,
      { accessToken: tokens.accessToken, deviceId: DEVICE },
      { variantId: variant.id, quantity: 1 },
      'CASH_ON_DELIVERY',
    );
  };

  const list = (headers: Record<string, string>, search: string) =>
    request(app.getHttpServer()).get('/api/v1/admin/orders').query({ search }).set(headers);

  describe('GET /admin/orders?search=', () => {
    it.each([
      ['the order number, in lower case', (n: string) => n.toLowerCase()],
      ['the end of the order number', (n: string) => n.slice(-6)],
      ['the recipient, in lower case', () => 'rahim'],
      ['the phone written the local way', () => '01712 345678'],
    ])('finds the order by %s', async (_label, term) => {
      const order = await placedOrder();
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);

      const response = await list(ops, term(order.orderNumber));

      expect(response.status).toBe(200);
      const { items } = response.body as { items: { id: string }[] };
      expect(items.map((o) => o.id)).toEqual([order.id]);
    });

    it('finds nothing for a search that matches no order', async () => {
      await placedOrder();
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);

      const response = await list(ops, 'Nobody Here');

      expect(response.body.items).toEqual([]);
    });

    it('answers 400 to a search over 64 characters', async () => {
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);

      expect((await list(ops, 'x'.repeat(65))).status).toBe(400);
    });
  });

  describe('GET /admin/orders/:id', () => {
    it('shows staff the order with its history', async () => {
      const order = await placedOrder();
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);

      const response = await request(app.getHttpServer())
        .get(`/api/v1/admin/orders/${order.id}`)
        .set(ops);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ id: order.id, orderNumber: order.orderNumber });
      expect(response.body.events).toEqual([
        expect.objectContaining({ fromStatus: null, toStatus: 'PLACED' }),
      ]);
    });

    it('answers 404 for an order that does not exist', async () => {
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);

      const response = await request(app.getHttpServer())
        .get(`/api/v1/admin/orders/${STRANGER_ORDER}`)
        .set(ops);

      expect(response.status).toBe(404);
    });

    it('answers 400 for an id that is not a uuid', async () => {
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);

      expect(
        (await request(app.getHttpServer()).get('/api/v1/admin/orders/BB-1').set(ops)).status,
      ).toBe(400);
    });

    it('answers 401 without a token, and 403 to a role that does not run orders', async () => {
      expect(
        (await request(app.getHttpServer()).get(`/api/v1/admin/orders/${STRANGER_ORDER}`)).status,
      ).toBe(401);

      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);
      expect(
        (
          await request(app.getHttpServer())
            .get(`/api/v1/admin/orders/${STRANGER_ORDER}`)
            .set(marketing)
        ).status,
      ).toBe(403);
    });

    it('answers 403 to a customer', async () => {
      const order = await placedOrder();
      const tokens = await loginAs(app, CUSTOMER_EMAIL, PASSWORD, DEVICE);

      const response = await request(app.getHttpServer())
        .get(`/api/v1/admin/orders/${order.id}`)
        .set(authHeaders(tokens.accessToken, DEVICE));

      expect(response.status).toBe(403);
    });
  });
});
