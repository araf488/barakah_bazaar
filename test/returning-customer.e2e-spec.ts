import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaClient, ProductVariant } from '../src/infra/prisma/prisma-client';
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
process.env.JWT_SECRET = 'e2e-returning-customer-signing-secret-32';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-returning';
const PASSWORD = 'correct horse battery staple';
const EMAIL = 'returning@barakahbazaar.com.bd';
const OTHER_EMAIL = 'other-returning@barakahbazaar.com.bd';
const SLUG = 'e2e-bkash-product';
const UNKNOWN_ORDER = '00000000-0000-4000-8000-000000000000';

/**
 * What brings a customer back, through the real pipeline: the saved-products list, and filling
 * the basket from a past order without ever going past the shelf or doubling up.
 */
describe('Returning customer (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let variant: ProductVariant;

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
    ({ variant } = await seedStore(prisma));
  });

  const signIn = async (email: string): Promise<Record<string, string>> => {
    await seedVerifiedUser(prisma, { email, password: PASSWORD });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
  };

  describe('/wishlist', () => {
    const path = `/api/v1/wishlist/${SLUG}`;

    it('needs a session on every route', async () => {
      const server = app.getHttpServer();
      const answers = [
        await request(server).get('/api/v1/wishlist'),
        await request(server).get(path),
        await request(server).put(path),
        await request(server).delete(path),
      ];
      expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401, 401]);
    });

    it('saves a product once however often it is asked, lists it, and lets it go', async () => {
      const headers = await signIn(EMAIL);
      const server = app.getHttpServer();

      const first = await request(server).put(path).set(headers);
      const second = await request(server).put(path).set(headers);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect(second.body).toEqual({ saved: true });

      const list = await request(server).get('/api/v1/wishlist').set(headers);
      expect(list.status).toBe(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({
        slug: SLUG,
        nameEn: 'bKash Product',
        fromPricePoysha: 15000,
        inStock: true,
      });

      const removed = await request(server).delete(path).set(headers);
      const again = await request(server).delete(path).set(headers);
      expect([removed.status, again.status]).toEqual([200, 200]);
      expect((await request(server).get(path).set(headers)).body).toEqual({ saved: false });
    });

    it('keeps one customer out of another customer’s list', async () => {
      const headers = await signIn(EMAIL);
      await request(app.getHttpServer()).put(path).set(headers);

      const others = await signIn(OTHER_EMAIL);
      const list = await request(app.getHttpServer()).get('/api/v1/wishlist').set(others);
      expect(list.body).toEqual({ items: [] });
    });

    it('answers 404 for a product the shop does not show', async () => {
      const headers = await signIn(EMAIL);
      const server = app.getHttpServer();
      expect((await request(server).put('/api/v1/wishlist/nothing').set(headers)).status).toBe(404);

      await prisma.product.updateMany({ where: { slug: SLUG }, data: { publishedAt: null } });
      expect((await request(server).put(path).set(headers)).status).toBe(404);
    });
  });

  describe('POST /cart/orders/:orderId', () => {
    /** A customer whose order of three has emptied their basket. */
    const customerWithOrder = async () => {
      await seedVerifiedUser(prisma, { email: EMAIL, password: PASSWORD });
      const { accessToken } = await loginAs(app, EMAIL, PASSWORD, DEVICE);
      const order = await placeOrder(
        app,
        { accessToken, deviceId: DEVICE },
        { variantId: variant.id, quantity: 3 },
        'CASH_ON_DELIVERY',
      );
      return { headers: authHeaders(accessToken, DEVICE), orderId: order.id };
    };
    const reorder = (orderId: string, headers: Record<string, string>) =>
      request(app.getHttpServer()).post(`/api/v1/cart/orders/${orderId}`).set(headers);

    it('fills the basket, and a second press does not double it', async () => {
      const { headers, orderId } = await customerWithOrder();

      const first = await reorder(orderId, headers);
      expect(first.status).toBe(200);
      expect(first.body.shortfalls).toEqual([]);
      expect(first.body.cart.itemCount).toBe(3);

      const second = await reorder(orderId, headers);
      expect(second.status).toBe(200);
      expect(second.body.cart.itemCount).toBe(3);
    });

    it('puts in what the shelf still has and names the rest', async () => {
      const { headers, orderId } = await customerWithOrder();
      const shelf = await prisma.inventory.findFirstOrThrow({ where: { variantId: variant.id } });
      await prisma.inventory.updateMany({
        where: { variantId: variant.id },
        data: { quantityOnHand: shelf.quantityReserved + 2 },
      });

      const answer = await reorder(orderId, headers);
      expect(answer.status).toBe(200);
      expect(answer.body.cart.itemCount).toBe(2);
      expect(answer.body.shortfalls).toEqual([
        {
          productNameEn: 'bKash Product',
          productNameBn: 'বিকাশ পণ্য',
          variantNameEn: '1 kg',
          orderedQuantity: 3,
          basketQuantity: 2,
        },
      ]);
    });

    it('leaves a withdrawn product out', async () => {
      const { headers, orderId } = await customerWithOrder();
      await prisma.product.updateMany({ where: { slug: SLUG }, data: { publishedAt: null } });

      const answer = await reorder(orderId, headers);
      expect(answer.status).toBe(200);
      expect(answer.body.cart.itemCount).toBe(0);
      expect(answer.body.shortfalls[0]).toMatchObject({ orderedQuantity: 3, basketQuantity: 0 });
    });

    it('refuses without a session, and hides orders that are not the caller’s', async () => {
      const { headers, orderId } = await customerWithOrder();
      expect((await reorder(orderId, {})).status).toBe(401);
      expect((await reorder('not-an-id', headers)).status).toBe(400);
      expect((await reorder(UNKNOWN_ORDER, headers)).status).toBe(404);

      const others = await signIn(OTHER_EMAIL);
      expect((await reorder(orderId, others)).status).toBe(404);
    });
  });
});
