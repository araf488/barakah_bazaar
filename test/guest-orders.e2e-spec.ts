import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { PrismaClient, UserRole } from '../src/infra/prisma/prisma-client';
import { AuthConstants } from '../src/modules/auth/auth.constants';
import { NotificationTokens } from '../src/modules/notification/notification.constants';
import { PaymentTokens } from '../src/modules/payment/payment.constants';
import {
  DATABASE_UNREACHABLE_MESSAGE,
  DatabaseSuiteLock,
  RecordingEmailSender,
  SEED_SCRYPT_PARAMETERS,
  TEST_DATABASE_URL,
  acquireDatabaseSuiteLock,
  applyMigrations,
  authHeaders,
  isTestDatabaseReachable,
  loginAs,
  resetDatabase,
  seedVerifiedUser,
  settleDetachedWork,
  testPrisma,
  waitForEmailTo,
} from './support/auth-fixtures';
import { SeededStore, clearStore, placeOrder, seedStore } from './support/order-fixtures';
import { FakeBkashGateway } from './support/payment-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-guest-orders-suite-signing-secret-32';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.AUTH_PHONE_RATE_LIMIT = '5';
process.env.ORDER_LOOKUP_RATE_LIMIT = '6';
process.env.WRITE_RATE_LIMIT = '1000';

/** Goes back afterwards. The gateway is a fake, so nothing ever calls the address. */
const PAYMENT_ENV = {
  PAYMENT_PROVIDER: 'sslcommerz',
  PAYMENT_API_URL: 'https://sslcommerz.invalid',
  PAYMENT_STORE_ID: 'e2e-store',
  PAYMENT_STORE_PASSWORD: 'e2e-store-password',
  PAYMENT_FALLBACK_EMAIL: 'receipts@e2e.barakahbazaar.test',
  API_PUBLIC_BASE_URL: 'https://api.e2e.barakahbazaar.test',
  APP_PUBLIC_BASE_URL: 'https://shop.e2e.barakahbazaar.test',
} as const;

const originalPaymentEnv: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries(PAYMENT_ENV)) {
  originalPaymentEnv[key] = process.env[key];
  process.env[key] = value;
}

const PASSWORD = 'correct horse battery staple';
const DEVICE = 'device-e2e-guest';
const GUEST_EMAIL = 'guest-e2e@barakahbazaar.com.bd';
const UNIT_POYSHA = 15_000;

let nextPhone = 0;
/** A number of its own for each test, so the limit per number of one is not felt by another. */
const newPhone = (): string => {
  nextPhone += 1;
  return `0179900${String(nextPhone).padStart(4, '0')}`;
};

/** Ordering without an account, through the real pipeline and a real Postgres. */
describe('Guest orders (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let store: SeededStore;
  let phone: string;
  let fee: number;
  const gateway = new FakeBkashGateway();
  const emails = new RecordingEmailSender();

  const post = (path: string, body: object): request.Test =>
    request(app.getHttpServer()).post(`/api/v1/guest-orders${path}`).send(body);

  const basket = (quantity = 1) => ({
    lines: [{ variantId: store.variant.id, quantity }],
    division: 'Dhaka',
    district: 'Dhaka',
    unit: 'Savar',
  });

  const details = (quantity = 1, overrides: object = {}) => ({
    ...basket(quantity),
    recipientName: 'Test Guest',
    phone,
    addressLine: 'House 12, Road 4',
    language: 'EN',
    seenTotalPoysha: UNIT_POYSHA * quantity + fee,
    requestKey: randomUUID(),
    ...overrides,
  });

  const signIn = async (email: string, role?: UserRole) => {
    await seedVerifiedUser(prisma, { email, password: PASSWORD, ...(role ? { role } : {}) });
    const { accessToken } = await loginAs(app, email, PASSWORD, DEVICE);
    return { accessToken, deviceId: DEVICE };
  };

  const orderRow = (orderNumber: string) =>
    prisma.order.findUniqueOrThrow({ where: { orderNumber }, include: { events: true } });

  beforeAll(async () => {
    if (!(await isTestDatabaseReachable())) {
      throw new Error(DATABASE_UNREACHABLE_MESSAGE);
    }
    suiteLock = await acquireDatabaseSuiteLock();
    applyMigrations();
    prisma = testPrisma();

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentTokens.PaymentGateway)
      .useValue(gateway)
      .overrideProvider(NotificationTokens.EmailSender)
      .useValue(emails)
      .compile();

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
      for (const [key, value] of Object.entries(originalPaymentEnv)) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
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
    await settleDetachedWork();
    await resetDatabase(prisma);
    await clearStore(prisma);
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    store = await seedStore(prisma);
    gateway.reset();
    phone = newPhone();
    const quote = await post('/quote', basket());
    expect(quote.status).toBe(200);
    fee = quote.body.feePoysha;
  });

  /** Nothing an order writes may be left behind by a refusal. */
  const expectRefused = async (response: Response, status: number, words: string) => {
    expect([response.status, response.body.message]).toEqual([
      status,
      expect.stringContaining(words),
    ]);
    expect(await prisma.stockReservation.count()).toBe(await prisma.order.count());
  };

  it('takes an order from nobody in particular, holds its stock and shows it again', async () => {
    const placed = await post('', details(2, { email: GUEST_EMAIL }));

    expect(placed.status).toBe(201);
    const { orderNumber } = placed.body as { orderNumber: string };
    expect(await orderRow(orderNumber)).toMatchObject({
      userId: null,
      guestEmail: GUEST_EMAIL,
      guestLanguage: 'EN',
      phone: `+88${phone}`,
      totalPoysha: BigInt(2 * UNIT_POYSHA + fee),
    });
    const shelf = await prisma.inventory.findFirstOrThrow();
    expect(shelf.quantityReserved).toBe(2);

    const found = await post('/find', { orderNumber: orderNumber.toLowerCase(), phone });
    expect(found.status).toBe(200);
    expect(found.body).toMatchObject({
      orderNumber,
      status: 'PLACED',
      totalPoysha: 2 * UNIT_POYSHA + fee,
      items: [{ quantity: 2 }],
      refundOnItsWayPoysha: 0,
    });
    const everything = JSON.stringify(found.body);
    expect(everything).not.toContain('Test Guest');
    expect(everything).not.toContain('House 12');
    expect(everything).not.toContain(GUEST_EMAIL);

    const email = await waitForEmailTo(emails, GUEST_EMAIL);
    expect(email.body).toContain(
      `https://shop.e2e.barakahbazaar.test/en/track-order?order=${orderNumber}`,
    );
    expect(email.body).not.toContain('House 12');
  });

  it('answers the same whichever half of the proof is wrong, and for an account’s order', async () => {
    const { body: mine } = await post('', details());
    const theirs = await placeOrder(
      app,
      await signIn('owner-e2e@barakahbazaar.com.bd'),
      { variantId: store.variant.id, quantity: 1 },
      'CASH_ON_DELIVERY',
    );

    const answers = [
      await post('/find', { orderNumber: mine.orderNumber, phone: '01712000000' }),
      await post('/find', { orderNumber: 'BB-20200101-999999', phone }),
      await post('/find', { orderNumber: theirs.orderNumber, phone: '01712345678' }),
      await post('/payments', { orderNumber: mine.orderNumber, phone: '01712000000' }),
    ];

    expect(
      answers.map(({ status, body }) => [status, (body as { message: string }).message]),
    ).toEqual(answers.map(() => [404, 'No order matches that order number and phone number.']));
  });

  it('places the same request once, however often and however fast it is sent', async () => {
    const same = details();

    const first = await post('', same);
    const again = await post('', same);

    expect([first.status, again.status]).toEqual([201, 201]);
    expect(again.body.orderNumber).toBe(first.body.orderNumber);
    expect(await prisma.order.count()).toBe(1);
  });

  it('writes one order when the same request arrives twice at once', async () => {
    const same = details();

    const [one, other] = await Promise.all([post('', same), post('', same)]);

    expect([one.status, other.status]).toEqual([201, 201]);
    expect(one.body.orderNumber).toBe(other.body.orderNumber);

    expect(await prisma.order.count()).toBe(1);
    expect((await prisma.inventory.findFirstOrThrow()).quantityReserved).toBe(1);
  });

  it('refuses what an account would be refused, and writes nothing', async () => {
    await expectRefused(await post('', details(1, { seenTotalPoysha: 1 })), 409, 'prices have');
    await expectRefused(await post('', details(1, { unit: 'Atlantis' })), 400, 'Atlantis');
    await prisma.product.updateMany({ data: { publishedAt: null } });
    await expectRefused(await post('', details()), 409, 'no longer sold');
    expect(await prisma.order.count()).toBe(0);
  });

  it('has no place for a promo code', async () => {
    const response = await post('', details(1, { promotionCode: 'EID' }));

    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('promotionCode');
  });

  describe('cash', () => {
    it('stops at 3000 taka an order; the same order paid online goes through', async () => {
      // 21 units are past free delivery, so the goods alone are what goes over.
      const dear = details(21, { seenTotalPoysha: 21 * UNIT_POYSHA });

      await expectRefused(await post('', dear), 409, 'cash orders can be up to 3000.00 taka');
      const online = await post('', { ...dear, paymentMethod: 'SSLCOMMERZ' });
      expect(online.status).toBe(201);
    });

    it('stops at two running orders for one number, even when they race', async () => {
      const answers = await Promise.all([1, 2, 3, 4].map(() => post('', details())));

      expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
        201, 201, 409, 409,
      ]);
      expect(await prisma.order.count()).toBe(2);
      await prisma.order.updateMany({ data: { status: 'DELIVERED' } });
      expect((await post('', details())).status).toBe(201);
    });

    it('is confirmed only by staff who say they called, and the history says so', async () => {
      const { orderNumber } = (await post('', details())).body;
      const { id } = await orderRow(orderNumber);
      const { accessToken } = await signIn('ops-guest@barakahbazaar.com.bd', UserRole.OPS);
      const ops = authHeaders(accessToken, DEVICE);
      const confirm = (body: object) =>
        request(app.getHttpServer())
          .patch(`/api/v1/admin/orders/${id}/status`)
          .set(ops)
          .send({ status: 'CONFIRMED', ...body });

      expect((await confirm({})).body.message).toBe(
        'This order was placed without an account. Call the customer first, then confirm it.',
      );
      const confirmed = await confirm({ calledCustomer: true });

      expect(confirmed.status).toBe(200);
      expect(confirmed.body).toMatchObject({ isGuest: true, status: 'CONFIRMED' });
      expect((await orderRow(orderNumber)).events.at(-1)?.note).toBe(
        'Confirmed with the customer by phone.',
      );
      const found = await post('/find', { orderNumber, phone });
      expect((found.body as { events: unknown[] }).events.at(-1)).toEqual({
        toStatus: 'CONFIRMED',
        createdAt: expect.any(String),
      });
    });
  });

  it('starts the online payment of a guest’s order for who knows both numbers', async () => {
    const { orderNumber } = (await post('', details(1, { paymentMethod: 'SSLCOMMERZ' }))).body;

    const started = await post('/payments', { orderNumber, phone });

    expect(started.status).toBe(201);
    expect(started.body.redirectUrl).toEqual(expect.stringMatching(/^https:/));
    expect(await prisma.paymentTransaction.count({ where: { order: { orderNumber } } })).toBe(1);
  });

  it('counts tries for one phone number, however the number is written', async () => {
    const tries = [];
    for (let turn = 0; turn < 7; turn += 1) {
      const spelling = turn % 2 === 0 ? phone : `+88${phone}`;
      tries.push((await post('/find', { orderNumber: `BB-${turn}`, phone: spelling })).status);
    }

    expect(tries).toEqual([404, 404, 404, 404, 404, 404, 429]);
  });
});
