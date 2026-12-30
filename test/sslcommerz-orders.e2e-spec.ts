import { createHash } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentTransactionStatus,
  PrismaClient,
  UserRole,
} from '../src/infra/prisma/prisma-client';
import { AuthConstants, AuthTokens } from '../src/modules/auth/auth.constants';
import { NotificationTokens } from '../src/modules/notification/notification.constants';
import type { AppConfigService } from '../src/config';
import type { PaymentReconciliationSweeper } from '../src/modules/payment/payment-reconciliation.sweeper';
import type { CheckoutOutcome } from '../src/modules/payment/ports/payment-gateway.port';
import { SslcommerzPaymentGateway } from '../src/modules/payment/gateways/sslcommerz-payment.gateway';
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
import { FakeBkashGateway, completedOutcome, refundPending } from './support/payment-fixtures';
import { RecordingSmsGateway } from './support/sms-fixtures';
import { createMockLogger } from './support/mocks';

// ConfigModule.forRoot() reads the environment when app.module.ts is imported, so everything
// is set at module scope, before the dynamic import inside beforeAll.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-sslcommerz-orders-suite-secret-32c';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';

/**
 * The payment settings this suite switches on go back afterwards. The gateway is replaced by a
 * fake, so nothing ever calls the address.
 */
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

const CUSTOMER_EMAIL = 'sslcommerz-customer@barakahbazaar.com.bd';
const PASSWORD = 'correct horse battery staple';
const DEVICE = 'device-e2e-sslcommerz';
const MINUTE_MS = 60_000;
/** 6,000 taka: 84 units go over the 500,000 taka SSLCommerz takes. */
const DEAR_PRICE_POYSHA = 600_000n;

const RETURN_ROUTE = '/api/v1/payments/sslcommerz/callback';
const NOTIFY_ROUTE = '/api/v1/payments/sslcommerz/ipn';
const RESULT = 'https://shop.e2e.barakahbazaar.test/checkout/payment-result';

// eslint-disable-next-line sonarjs/hashing -- the hash SSLCommerz signs with, not our choice
const md5 = (text: string): string => createHash('md5').update(text).digest('hex');

/** The form SSLCommerz posts about a payment, signed the way SSLCommerz signs it. */
const signedForm = (
  paymentId: string,
  password: string = PAYMENT_ENV.PAYMENT_STORE_PASSWORD,
): Record<string, string> => {
  const signed: Record<string, string> = {
    amount: '1.00',
    card_no: '418117XXXXXX6675',
    status: 'VALID',
    tran_id: paymentId,
    value_a: '',
  };
  const text = `amount=1.00&card_no=418117XXXXXX6675&status=VALID&store_passwd=${md5(password)}&tran_id=${paymentId}&value_a=`;
  return { ...signed, verify_key: Object.keys(signed).join(','), verify_sign: md5(text) };
};

interface Session {
  accessToken: string;
  deviceId: string;
}

/** Orders paid through SSLCommerz: a real Postgres holding the new enum value, and a fake gateway. */
describe('SSLCommerz orders (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let store: SeededStore;
  let session: Session;
  let newSweeper: () => PaymentReconciliationSweeper;
  const gateway = new FakeBkashGateway();
  const emails = new RecordingEmailSender();

  const signIn = async (email: string, role?: UserRole): Promise<Session> => {
    await seedVerifiedUser(prisma, { email, password: PASSWORD, ...(role ? { role } : {}) });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return { accessToken: tokens.accessToken, deviceId: DEVICE };
  };

  const headers = (who: Session = session): Record<string, string> =>
    authHeaders(who.accessToken, who.deviceId);

  const place = (method: PaymentMethod, quantity = 1): ReturnType<typeof placeOrder> =>
    placeOrder(app, session, { variantId: store.variant.id, quantity }, method);

  /** What the customer's own order page is told about money on its way back. */
  const comingBack = async (orderId: string): Promise<unknown> => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set(headers());
    expect(response.status).toBe(200);
    return response.body.refundOnItsWayPoysha;
  };

  const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });

  /** Nothing an order writes may be left behind by a refusal. */
  const expectNothingPlaced = async (): Promise<void> => {
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.stockReservation.count()).toBe(0);
    expect(await prisma.cartItem.count()).toBe(1);
  };

  beforeAll(async () => {
    if (!(await isTestDatabaseReachable())) {
      throw new Error(DATABASE_UNREACHABLE_MESSAGE);
    }

    suiteLock = await acquireDatabaseSuiteLock();
    applyMigrations();
    prisma = testPrisma();

    const { AppModule } = await import('../src/app.module');
    const sms = new RecordingSmsGateway();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentTokens.PaymentGateway)
      .useValue(gateway)
      .overrideProvider(AuthTokens.SmsGateway)
      .useValue(sms)
      .overrideProvider(NotificationTokens.SmsGateway)
      .useValue(sms)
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
    const { PaymentReconciliationSweeper: Sweeper } =
      await import('../src/modules/payment/payment-reconciliation.sweeper');
    const { HostedCheckoutService } =
      await import('../src/modules/payment/hosted-checkout.service');
    const { PaymentRepository } = await import('../src/modules/payment/payment.repository');
    const { NotificationService } =
      await import('../src/modules/notification/notification.service');
    // A fresh one per pass: what one has just asked about sits out of its own next pass.
    newSweeper = () =>
      new Sweeper(
        app.get(PaymentRepository),
        app.get(HostedCheckoutService),
        gateway,
        app.get(NotificationService),
        app.get<AppConfigService>(ConfigService),
        createMockLogger(),
      );
    // The real signature check; only the calls out to SSLCommerz are faked.
    const adapter = new SslcommerzPaymentGateway(
      app.get<AppConfigService>(ConfigService),
      createMockLogger(),
    );
    gateway.readNotificationsWith((form) => adapter.paymentIdFromNotification(form));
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
    await prisma.promotion.deleteMany();
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    await clearStore(prisma);
    gateway.reset();
    emails.reset();
    store = await seedStore(prisma);
    session = await signIn(CUSTOMER_EMAIL);
  });

  it('is listed with the amounts it takes', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/payments/methods');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      methods: ['CASH_ON_DELIVERY', 'SSLCOMMERZ'],
      onlineAmountRange: { minPoysha: 1_000, maxPoysha: 50_000_000 },
    });
  });

  it('places the order and holds its stock for half an hour, not a week', async () => {
    const order = await place('SSLCOMMERZ');

    expect(await orderRow(order.id)).toMatchObject({
      paymentMethod: 'SSLCOMMERZ',
      status: OrderStatus.PLACED,
      paymentStatus: PaymentStatus.PENDING,
    });
    const hold = await prisma.stockReservation.findFirstOrThrow({
      where: { referenceId: order.id },
    });
    const minutes = (hold.expiresAt.getTime() - Date.now()) / MINUTE_MS;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it('still places a cash on delivery order', async () => {
    const order = await place('CASH_ON_DELIVERY');

    expect((await orderRow(order.id)).paymentMethod).toBe('CASH_ON_DELIVERY');
  });

  it('refuses bKash, which is not the provider, and leaves the basket alone', async () => {
    await expect(place('BKASH')).rejects.toThrow(
      /got 409 .*That payment method is not available right now\. Choose cash on delivery\./,
    );
    await expectNothingPlaced();
  });

  it('refuses an order over 500,000 taka, which cash on delivery still takes', async () => {
    await prisma.productVariant.update({
      where: { id: store.variant.id },
      data: { pricePoysha: DEAR_PRICE_POYSHA },
    });

    await expect(place('SSLCOMMERZ', 84)).rejects.toThrow(
      /got 409 .*Online payment takes orders from 10\.00 to 500000\.00 taka/,
    );
    await expectNothingPlaced();

    await prisma.cartItem.deleteMany();
    const order = await place('CASH_ON_DELIVERY', 84);
    expect((await orderRow(order.id)).totalPoysha).toBeGreaterThan(50_000_000n);
  });

  it('switches to cash on delivery and holds the stock for a week', async () => {
    const order = await place('SSLCOMMERZ');

    const switched = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${order.id}/payment-method`)
      .set(headers())
      .send({ paymentMethod: 'CASH_ON_DELIVERY' });

    expect(switched.status).toBe(200);
    expect(switched.body.paymentMethod).toBe('CASH_ON_DELIVERY');
    const hold = await prisma.stockReservation.findFirstOrThrow({
      where: { referenceId: order.id },
    });
    expect((hold.expiresAt.getTime() - Date.now()) / MINUTE_MS).toBeGreaterThan(167 * 60);
  });

  it('cannot be confirmed by staff before it is paid', async () => {
    const order = await place('SSLCOMMERZ');
    const staff = await signIn('sslcommerz-ops@barakahbazaar.com.bd', UserRole.OPS);

    const response = await request(app.getHttpServer())
      .patch(`/api/v1/admin/orders/${order.id}/status`)
      .set(headers(staff))
      .send({ status: OrderStatus.CONFIRMED });

    expect(response.status).toBe(409);
    expect(response.body.message).toBe(
      'An order paid online is confirmed when its payment arrives. Wait for the payment, or have the customer switch it to cash on delivery.',
    );
    expect((await orderRow(order.id)).status).toBe(OrderStatus.PLACED);
  });

  describe('the emails about a cash order', () => {
    it('follow it from received to delivered, in the language of the customer', async () => {
      await prisma.user.update({
        where: { email: CUSTOMER_EMAIL },
        data: { preferredLanguage: 'EN', fullName: 'Aisha Rahman' },
      });
      const order = await place('CASH_ON_DELIVERY');
      const received = await waitForEmailTo(emails, CUSTOMER_EMAIL);
      expect(received.subject).toBe(`We have your order ${order.orderNumber}`);
      expect(received.body).toContain('Hello Aisha,');
      expect(received.body).toContain('- bKash Product, 1 × 1 kg: ৳150.00');

      const staff = await signIn('sslcommerz-ops@barakahbazaar.com.bd', UserRole.OPS);
      const moveTo = async (status: OrderStatus): Promise<void> => {
        const moved = await request(app.getHttpServer())
          .patch(`/api/v1/admin/orders/${order.id}/status`)
          .set(headers(staff))
          .send({ status });
        expect(moved.status).toBe(200);
      };

      await moveTo(OrderStatus.CONFIRMED);
      const confirmed = await waitForEmailTo(emails, CUSTOMER_EMAIL, 1);
      expect(confirmed.subject).toBe(`Order ${order.orderNumber} is confirmed`);
      expect(confirmed.body).toContain('in cash for when it arrives.');

      // Packing sends no email, so the next one is about the rider.
      await moveTo(OrderStatus.PICKING);
      await moveTo(OrderStatus.DISPATCHED);
      const onTheWay = await waitForEmailTo(emails, CUSTOMER_EMAIL, 2);
      expect(onTheWay.subject).toBe(`Order ${order.orderNumber} is on the way`);
      expect(onTheWay.body).toContain('in cash ready.');

      await moveTo(OrderStatus.DELIVERED);
      const delivered = await waitForEmailTo(emails, CUSTOMER_EMAIL, 3);
      expect(delivered.subject).toBe(`Order ${order.orderNumber} was delivered`);
      expect(delivered.body).toContain(
        '\nhttps://shop.e2e.barakahbazaar.test/en/account/reviews\n',
      );
      await settleDetachedWork();
      expect(emails.sent).toHaveLength(4);
    });

    it('name the promo code the order used beside what it took off', async () => {
      await prisma.promotion.create({
        data: {
          code: 'EID25',
          nameEn: 'Eid',
          type: 'FIXED_AMOUNT',
          value: 5_000n,
          startsAt: new Date(Date.now() - MINUTE_MS),
        },
      });

      await placeOrder(
        app,
        session,
        { variantId: store.variant.id, quantity: 1 },
        'CASH_ON_DELIVERY',
        'EID25',
      );

      const { body } = await waitForEmailTo(emails, CUSTOMER_EMAIL);
      expect(body).toContain('\nপ্রোমো কোড EID25: −৳৫০.০০\n');
      expect(body).toContain('এখানে অনলাইনে পরিশোধ করুন:');
      expect(body).toContain('/checkout/pay/');
    });

    it('say how much cash staff gave back, once for each time they did', async () => {
      const order = await place('CASH_ON_DELIVERY');
      await prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.DELIVERED },
      });
      const admin = await signIn('sslcommerz-cash@barakahbazaar.com.bd', UserRole.SUPER_ADMIN);
      const post = async (path: string, body: object): Promise<void> => {
        const done = await request(app.getHttpServer())
          .post(`/api/v1/admin/payments/orders/${order.id}/${path}`)
          .set(headers(admin))
          .send(body);
        expect(done.status).toBe(201);
      };
      await post('cash', {});
      await settleDetachedWork();
      const before = emails.sent.length;

      await post('refund', { amountPoysha: 5000 });
      const first = await waitForEmailTo(emails, CUSTOMER_EMAIL, before);
      await post('refund', { amountPoysha: 2500 });
      const second = await waitForEmailTo(emails, CUSTOMER_EMAIL, before + 1);

      expect(first.body).toContain('নগদ দেওয়া টাকা থেকে ৳৫০.০০ ফেরত দিয়েছি।');
      expect(second.body).toContain('নগদ দেওয়া টাকা থেকে ৳২৫.০০ ফেরত দিয়েছি।');
      await settleDetachedWork();
      expect(emails.sent).toHaveLength(before + 2);
    });

    it('never go to an address its owner has not confirmed', async () => {
      await prisma.user.update({
        where: { email: CUSTOMER_EMAIL },
        data: { emailVerifiedAt: null },
      });

      const order = await place('CASH_ON_DELIVERY');
      await settleDetachedWork();

      expect(emails.sent).toEqual([]);
      const rows = await prisma.notification.findMany({ where: { referenceId: order.id } });
      expect(rows.map(({ channel }) => channel)).toEqual(['SMS']);
    });
  });

  describe('the routes SSLCommerz posts to', () => {
    it.each([
      ['an unknown payment', 'tran_id=NOBODYS'],
      ['no payment', 'status=VALID'],
      ['a payment given twice', 'tran_id=A&tran_id=B'],
      ['an empty form', ''],
    ])('sends the browser on as failed, never an error page, for %s', async (_label, form) => {
      const response = await request(app.getHttpServer())
        .post(RETURN_ROUTE)
        .type('form')
        .send(form);

      expect(response.status).toBe(303);
      expect(response.headers.location).toBe(`${RESULT}?outcome=failed`);
      expect(gateway.queryCalls).toEqual([]);
    });

    it('takes a signed notification about a payment that is not ours, and changes nothing', async () => {
      const response = await request(app.getHttpServer())
        .post(NOTIFY_ROUTE)
        .type('form')
        .send(signedForm('NOBODYS'));

      expect(response.status).toBe(200);
      expect(gateway.queryCalls).toEqual([]);
    });

    it('refuses an unsigned notification', async () => {
      const response = await request(app.getHttpServer())
        .post(NOTIFY_ROUTE)
        .type('form')
        .send({ tran_id: 'NOBODYS', status: 'VALID' });

      expect(response.status).toBe(400);
    });
  });

  describe('with a payment under way', () => {
    /** Starts the payment as the customer does. */
    const openAttempt = async (orderId: string): Promise<string> => {
      const started = await request(app.getHttpServer())
        .post(`/api/v1/orders/${orderId}/payments`)
        .set(headers());
      expect(started.status).toBe(201);
      return gateway.latestPaymentId();
    };

    /** The form SSLCommerz's page posts from the customer's browser, which carries no token. */
    const comeBack = (paymentId: string, status = 'VALID') =>
      request(app.getHttpServer())
        .post(RETURN_ROUTE)
        .set('Origin', 'https://sandbox.sslcommerz.com')
        .type('form')
        .send({ tran_id: paymentId, status, amount: '1.00', card_no: '418117XXXXXX6675' });

    const notify = (form: Record<string, string>) =>
      request(app.getHttpServer()).post(NOTIFY_ROUTE).type('form').send(form);

    const attemptRow = (paymentId: string) =>
      prisma.paymentTransaction.findFirstOrThrow({ where: { gatewayReference: paymentId } });

    it('is confirmed by the payment, under its own name in the ledger and the history', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);
      expect(gateway.createCalls[0]).toMatchObject({
        callbackUrl: 'https://api.e2e.barakahbazaar.test/api/v1/payments/sslcommerz/callback',
        notifyUrl: 'https://api.e2e.barakahbazaar.test/api/v1/payments/sslcommerz/ipn',
      });
      gateway.scriptQuery(
        paymentId,
        completedOutcome('BANK-1', BigInt(order.totalPoysha), order.orderNumber),
      );

      const response = await comeBack(paymentId);

      expect(response.status).toBe(303);
      expect(response.headers.location).toBe(`${RESULT}?order=${order.orderNumber}&outcome=paid`);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentHeldAt: null,
      });
      expect(await prisma.paymentTransaction.findMany()).toEqual([
        expect.objectContaining({
          method: 'SSLCOMMERZ',
          status: PaymentTransactionStatus.CAPTURED,
          gatewayReference: paymentId,
          gatewayTransactionId: 'BANK-1',
        }),
      ]);
      const confirmed = await prisma.orderEvent.findFirstOrThrow({
        where: { orderId: order.id, toStatus: OrderStatus.CONFIRMED },
      });
      expect(confirmed.note).toBe('Paid online through SSLCommerz.');
    });

    it('emails that it waits for the money, then once that it is confirmed', async () => {
      const order = await place('SSLCOMMERZ');
      const waiting = await waitForEmailTo(emails, CUSTOMER_EMAIL);
      expect(waiting.subject).toBe(`অর্ডার ${order.orderNumber} আপনার পেমেন্টের অপেক্ষায়`);
      expect(waiting.body).toContain(
        `\nhttps://shop.e2e.barakahbazaar.test/bn/checkout/pay/${order.id}\n`,
      );

      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(
        paymentId,
        completedOutcome('BANK-1', BigInt(order.totalPoysha), order.orderNumber),
      );
      // The browser and SSLCommerz's server both report the same payment.
      expect((await comeBack(paymentId)).status).toBe(303);
      expect((await notify(signedForm(paymentId))).status).toBe(200);
      await waitForEmailTo(emails, CUSTOMER_EMAIL, 1);
      await settleDetachedWork();

      expect(emails.sent.map(({ subject }) => subject)).toEqual([
        waiting.subject,
        `অর্ডার ${order.orderNumber} নিশ্চিত হয়েছে`,
      ]);
      expect(emails.sent[1]?.body).toContain('আপনার পেমেন্ট পেয়েছি');
      const rows = await prisma.notification.findMany({
        where: { referenceId: order.id, channel: 'EMAIL' },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows).toEqual([
        expect.objectContaining({ templateId: 'order.placed', status: 'SENT' }),
        expect.objectContaining({ templateId: 'order.confirmed', status: 'SENT' }),
      ]);
    });

    it('emails a customer whose payment failed the way back to it, once', async () => {
      const order = await place('SSLCOMMERZ');
      await waitForEmailTo(emails, CUSTOMER_EMAIL);

      const failOnce = async (): Promise<void> => {
        const paymentId = await openAttempt(order.id);
        gateway.scriptQuery(paymentId, { kind: 'failed', reason: 'declined' });
        expect((await comeBack(paymentId, 'FAILED')).status).toBe(303);
      };
      await failOnce();
      await failOnce();
      const failed = await waitForEmailTo(emails, CUSTOMER_EMAIL, 1);
      await settleDetachedWork();

      expect(failed.subject).toBe(`অর্ডার ${order.orderNumber} এর পেমেন্ট সফল হয়নি`);
      expect(failed.body).toContain(
        `\nhttps://shop.e2e.barakahbazaar.test/bn/checkout/pay/${order.id}\n`,
      );
      expect(emails.sent).toHaveLength(2);
    });

    it('emails the customer when the time to pay runs out and the sweep cancels the order', async () => {
      const order = await place('SSLCOMMERZ');
      await waitForEmailTo(emails, CUSTOMER_EMAIL);
      await prisma.stockReservation.updateMany({
        where: { referenceId: order.id },
        data: { expiresAt: new Date(Date.now() - MINUTE_MS) },
      });

      const { ReservationSweeper } =
        await import('../src/modules/order/reservation-sweeper.service');
      await app.get(ReservationSweeper).sweep();

      const cancelled = await waitForEmailTo(emails, CUSTOMER_EMAIL, 1);
      expect((await orderRow(order.id)).status).toBe(OrderStatus.CANCELLED);
      expect(cancelled.subject).toBe(`অর্ডার ${order.orderNumber} বাতিল হয়েছে`);
      expect(cancelled.body).toContain('সময়মতো পেমেন্ট পাইনি');
      const rows = await prisma.notification.findMany({
        where: { referenceId: order.id, templateId: 'order.cancelled' },
      });
      expect(rows.map(({ channel }) => channel).sort((a, b) => a.localeCompare(b))).toEqual([
        'EMAIL',
        'SMS',
      ]);
    });

    it('emails that the money goes back when the customer cancels a paid order', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(
        paymentId,
        completedOutcome('BANK-1', BigInt(order.totalPoysha), order.orderNumber),
      );
      await comeBack(paymentId);
      await waitForEmailTo(emails, CUSTOMER_EMAIL, 1);

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${order.id}/cancel`)
        .set(headers())
        .send({ reason: 'Changed my mind' });
      expect(response.status).toBeLessThan(300);

      const cancelled = await waitForEmailTo(emails, CUSTOMER_EMAIL, 2);
      expect(cancelled.body).toContain('আপনার কথামতো অর্ডারটি বাতিল করেছি।');
      expect(cancelled.body).toContain('আপনার টাকা ফেরত পাঠাচ্ছি');
      expect(cancelled.body).not.toContain('Changed my mind');
    });

    describe('for a cash order', () => {
      let order: Awaited<ReturnType<typeof place>>;
      let ops: Session;

      const admin = (path: string) => `/api/v1/admin/${path}`;
      const moveOnly = (status: OrderStatus) =>
        request(app.getHttpServer())
          .patch(admin(`orders/${order.id}/status`))
          .set(headers(ops))
          .send({ status });
      /** Staff take the order through each of these, and each has to work. */
      const moveThrough = async (...statuses: OrderStatus[]): Promise<void> => {
        for (const status of statuses) {
          expect((await moveOnly(status)).status).toBe(200);
        }
      };
      const collectCash = () =>
        request(app.getHttpServer())
          .post(admin(`payments/orders/${order.id}/cash`))
          .set(headers(ops))
          .send({});
      const paysInFull = (paymentId: string, risky = false): void =>
        gateway.scriptQuery(paymentId, {
          ...completedOutcome('BANK-1', BigInt(order.totalPoysha), order.orderNumber),
          risky,
        } as CheckoutOutcome);
      const money = () =>
        prisma.paymentTransaction.findMany({
          orderBy: { createdAt: 'asc' },
          select: { method: true, direction: true, status: true },
        });
      const ONLINE_CHARGE = { method: 'SSLCOMMERZ', direction: 'CHARGE', status: 'CAPTURED' };
      const ONLINE_REFUND = { method: 'SSLCOMMERZ', direction: 'REFUND', status: 'CAPTURED' };
      const CASH_CHARGE = { method: 'CASH_ON_DELIVERY', direction: 'CHARGE', status: 'CAPTURED' };

      beforeEach(async () => {
        ops = await signIn('sslcommerz-ops@barakahbazaar.com.bd', UserRole.OPS);
        order = await place('CASH_ON_DELIVERY');
      });

      it('changes nothing until the money comes, then confirms it as paid online', async () => {
        const holdEnds = async (): Promise<Date> =>
          (await prisma.stockReservation.findFirstOrThrow({ where: { referenceId: order.id } }))
            .expiresAt;
        const heldUntil = await holdEnds();

        const paymentId = await openAttempt(order.id);
        expect(await orderRow(order.id)).toMatchObject({
          status: 'PLACED',
          paymentMethod: 'CASH_ON_DELIVERY',
          paymentStatus: 'PENDING',
        });
        expect(await holdEnds()).toEqual(heldUntil);

        paysInFull(paymentId);
        const back = await comeBack(paymentId);

        expect(back.headers.location).toBe(`${RESULT}?order=${order.orderNumber}&outcome=paid`);
        expect(await orderRow(order.id)).toMatchObject({
          status: 'CONFIRMED',
          paymentMethod: 'SSLCOMMERZ',
          paymentStatus: 'PAID',
        });
        await newSweeper().sweep();
        expect(await money()).toEqual([ONLINE_CHARGE]);
      });

      it.each([
        ['confirmed', [OrderStatus.CONFIRMED], [OrderStatus.PICKING, OrderStatus.DISPATCHED]],
        ['packed', [OrderStatus.CONFIRMED, OrderStatus.PICKING], [OrderStatus.DISPATCHED]],
      ] as const)(
        'is paid while it is being %s, and the rider then has nothing to collect',
        async (_state, before, after) => {
          await moveThrough(...before);
          const paymentId = await openAttempt(order.id);
          paysInFull(paymentId);
          await waitForEmailTo(emails, CUSTOMER_EMAIL, 1);

          await comeBack(paymentId);

          expect(await orderRow(order.id)).toMatchObject({
            status: before.at(-1),
            paymentMethod: 'SSLCOMMERZ',
            paymentStatus: 'PAID',
          });
          const told = await waitForEmailTo(emails, CUSTOMER_EMAIL, 2);
          expect(told.subject).toContain(order.orderNumber);
          expect(told.body).toMatch(/nothing to pay when your order arrives|আর কিছু দিতে হবে না/);

          await moveThrough(...after);
          const cash = await collectCash();
          expect(cash.status).toBe(409);
          expect(cash.body.message).toBe('This order is not paid by cash on delivery.');
          await newSweeper().sweep();
          expect(await money()).toEqual([ONLINE_CHARGE]);
        },
      );

      it.each([
        ['failed', { kind: 'failed', reason: 'declined' }],
        ['cancelled', { kind: 'cancelled', reason: 'backed out' }],
      ] as const)(
        'stays a cash order when the payment %s, and the rider collects the cash',
        async (outcome, answer) => {
          await moveThrough(OrderStatus.CONFIRMED);
          const paymentId = await openAttempt(order.id);
          gateway.scriptQuery(paymentId, answer);

          const back = await comeBack(paymentId, 'FAILED');

          expect(back.headers.location).toContain(`outcome=${outcome}`);
          expect(await orderRow(order.id)).toMatchObject({
            status: 'CONFIRMED',
            paymentMethod: 'CASH_ON_DELIVERY',
            paymentStatus: 'PENDING',
          });
          await moveThrough(OrderStatus.PICKING, OrderStatus.DISPATCHED);
          expect((await collectCash()).status).toBe(201);
          expect((await orderRow(order.id)).paymentStatus).toBe('PAID');
        },
      );

      it('gets the money back when it comes after the rider set out, and is still paid in cash', async () => {
        await moveThrough(OrderStatus.CONFIRMED, OrderStatus.PICKING);
        const paymentId = await openAttempt(order.id);
        await moveThrough(OrderStatus.DISPATCHED);
        paysInFull(paymentId);

        const back = await comeBack(paymentId);
        await settleDetachedWork();

        expect(back.headers.location).toContain('outcome=failed');
        expect(await money()).toEqual([ONLINE_CHARGE, ONLINE_REFUND]);
        expect(await orderRow(order.id)).toMatchObject({
          status: 'DISPATCHED',
          paymentMethod: 'CASH_ON_DELIVERY',
          paymentStatus: 'PENDING',
        });
        expect((await collectCash()).status).toBe(201);
      });

      it('gets the money back when it comes after the cash, which stays', async () => {
        await moveThrough(OrderStatus.CONFIRMED, OrderStatus.PICKING);
        const paymentId = await openAttempt(order.id);
        await moveThrough(OrderStatus.DISPATCHED);
        expect((await collectCash()).status).toBe(201);
        paysInFull(paymentId);

        await comeBack(paymentId);
        await settleDetachedWork();
        await newSweeper().sweep();

        expect(await money()).toEqual([ONLINE_CHARGE, CASH_CHARGE, ONLINE_REFUND]);
        expect(await orderRow(order.id)).toMatchObject({
          paymentMethod: 'CASH_ON_DELIVERY',
          paymentStatus: 'PAID',
        });
      });

      it('cannot be paid online once the rider has it', async () => {
        await moveThrough(OrderStatus.CONFIRMED, OrderStatus.PICKING, OrderStatus.DISPATCHED);

        const started = await request(app.getHttpServer())
          .post(`/api/v1/orders/${order.id}/payments`)
          .set(headers());

        expect(started.status).toBe(409);
        expect(started.body.message).toBe(
          'The rider is already on the way with this order. Please pay in cash.',
        );
        expect(gateway.createCalls).toHaveLength(0);
      });

      it('is either paid online or sent out for cash when both happen at once, never both', async () => {
        await moveThrough(OrderStatus.CONFIRMED, OrderStatus.PICKING);
        const paymentId = await openAttempt(order.id);
        paysInFull(paymentId);

        const [sent] = await Promise.all([moveOnly(OrderStatus.DISPATCHED), comeBack(paymentId)]);
        await settleDetachedWork();
        await newSweeper().sweep();

        expect(sent.status).toBe(200);
        const { status, paymentMethod } = await orderRow(order.id);
        expect(status).toBe('DISPATCHED');
        const paidOnline = paymentMethod === 'SSLCOMMERZ';
        expect(await money()).toEqual(
          paidOnline ? [ONLINE_CHARGE] : [ONLINE_CHARGE, ONLINE_REFUND],
        );
        expect((await collectCash()).status).toBe(paidOnline ? 409 : 201);
      });

      it('does not leave with the rider until staff approve a payment SSLCommerz warned about', async () => {
        await moveThrough(OrderStatus.CONFIRMED, OrderStatus.PICKING);
        const paymentId = await openAttempt(order.id);
        paysInFull(paymentId, true);
        await comeBack(paymentId);

        const waiting = await request(app.getHttpServer())
          .get(admin('orders?paymentHeld=true'))
          .set(headers(ops));
        expect((waiting.body.items as { id: string }[]).map(({ id }) => id)).toEqual([order.id]);
        expect((await moveOnly(OrderStatus.DISPATCHED)).status).toBe(409);

        const approved = await request(app.getHttpServer())
          .post(admin(`payments/orders/${order.id}/approval`))
          .set(headers(ops));
        expect(approved.status).toBe(200);
        await moveThrough(OrderStatus.DISPATCHED);
      });
    });

    describe('that SSLCommerz warned about', () => {
      let order: Awaited<ReturnType<typeof place>>;
      let ops: Session;

      const asStaff = (path: string, who: Session = ops) => ({
        get: () => request(app.getHttpServer()).get(`/api/v1/admin/${path}`).set(headers(who)),
        post: () => request(app.getHttpServer()).post(`/api/v1/admin/${path}`).set(headers(who)),
        move: (status: OrderStatus) =>
          request(app.getHttpServer())
            .patch(`/api/v1/admin/${path}/status`)
            .set(headers(who))
            .send({ status }),
      });
      const approval = () => `payments/orders/${order.id}/approval`;
      const approvals = () =>
        prisma.adminAuditLog.findMany({ where: { action: 'payment.approved' } });

      beforeEach(async () => {
        order = await place('SSLCOMMERZ');
        const paymentId = await openAttempt(order.id);
        gateway.scriptQuery(paymentId, {
          ...completedOutcome('BANK-1', BigInt(order.totalPoysha), order.orderNumber),
          risky: true,
        } as CheckoutOutcome);
        const back = await comeBack(paymentId);
        expect(back.headers.location).toBe(`${RESULT}?order=${order.orderNumber}&outcome=paid`);
        ops = await signIn('sslcommerz-ops@barakahbazaar.com.bd', UserRole.OPS);
      });

      it('is paid and confirmed, and waits until staff approve it', async () => {
        expect(await orderRow(order.id)).toMatchObject({
          status: OrderStatus.CONFIRMED,
          paymentStatus: PaymentStatus.PAID,
          paymentHeldAt: expect.any(Date),
        });
        const own = await request(app.getHttpServer())
          .get(`/api/v1/orders/${order.id}`)
          .set(headers());
        expect(own.body.paymentHeld).toBe(true);

        const refused = await asStaff(`orders/${order.id}`).move(OrderStatus.PICKING);
        expect(refused.status).toBe(409);
        expect(refused.body.message).toBe(
          'This payment needs a check before the order goes any further. Approve the payment, or cancel the order to refund it.',
        );

        const approved = await asStaff(approval()).post();
        expect(approved.status).toBe(200);
        expect(approved.body).toMatchObject({ orderId: order.id, method: 'SSLCOMMERZ' });
        expect(await approvals()).toEqual([
          expect.objectContaining({
            actorEmail: 'sslcommerz-ops@barakahbazaar.com.bd',
            actorRole: 'OPS',
            entityType: 'PaymentTransaction',
            entityId: approved.body.id,
          }),
        ]);

        const picking = await asStaff(`orders/${order.id}`).move(OrderStatus.PICKING);
        expect(picking.status).toBe(200);
        expect(picking.body.paymentHeld).toBe(false);
      });

      it('is found by the filter until it is approved', async () => {
        await place('CASH_ON_DELIVERY');
        const waiting = async (): Promise<string[]> => {
          const found = await asStaff('orders?paymentHeld=true').get();
          expect(found.status).toBe(200);
          return (found.body.items as { id: string }[]).map(({ id }) => id);
        };

        expect(await waiting()).toEqual([order.id]);
        await asStaff(approval()).post();
        expect(await waiting()).toEqual([]);
      });

      it('is approved once when two people press at the same time', async () => {
        const answers = await Promise.all([asStaff(approval()).post(), asStaff(approval()).post()]);

        expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
        expect(await approvals()).toHaveLength(1);
      });

      it('gives the money back when it is cancelled instead, and cannot be approved after', async () => {
        const cancelled = await asStaff(`orders/${order.id}`).move(OrderStatus.CANCELLED);
        expect(cancelled.status).toBe(200);
        expect(cancelled.body.paymentHeld).toBe(false);

        const late = await asStaff(approval()).post();
        expect(late.status).toBe(409);
        expect(late.body.message).toBe(
          'The payment for this order is not waiting for approval. Reload the order.',
        );

        await newSweeper().sweep();
        expect(gateway.refundCalls).toHaveLength(1);
        expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.REFUNDED);
      });

      it('is approved only by those who run orders', async () => {
        const warehouse = await signIn('sslcommerz-wh@barakahbazaar.com.bd', UserRole.WAREHOUSE);

        expect(
          (await request(app.getHttpServer()).post(`/api/v1/admin/${approval()}`)).status,
        ).toBe(401);
        expect((await asStaff(approval(), warehouse).post()).status).toBe(403);
        expect((await asStaff(approval(), session).post()).status).toBe(403);
        expect((await asStaff('payments/orders/not-an-id/approval').post()).status).toBe(400);
        const nobody = 'payments/orders/00000000-0000-4000-8000-000000000000/approval';
        expect((await asStaff(nobody).post()).status).toBe(404);
        expect(await approvals()).toEqual([]);
        expect((await orderRow(order.id)).paymentHeldAt).not.toBeNull();
      });
    });

    it('never counts a payment of the wrong amount, and still takes a right one after it', async () => {
      const order = await place('SSLCOMMERZ');
      const total = BigInt(order.totalPoysha);
      const wrong = await openAttempt(order.id);
      gateway.scriptQuery(wrong, completedOutcome('BANK-WRONG', total - 1n, order.orderNumber));
      const refused = await comeBack(wrong);
      expect(refused.headers.location).toBe(`${RESULT}?order=${order.orderNumber}&outcome=failed`);

      const mismatched = await prisma.paymentTransaction.findFirstOrThrow({
        where: { gatewayReference: wrong },
      });
      expect(mismatched).toMatchObject({
        status: PaymentTransactionStatus.CAPTURED,
        amountPoysha: total - 1n,
        failureReason: 'SSLCommerz completed a different amount or order.',
      });
      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PENDING);

      const right = await openAttempt(order.id);
      gateway.scriptQuery(right, completedOutcome('BANK-RIGHT', total, order.orderNumber));

      expect((await comeBack(right)).headers.location).toBe(
        `${RESULT}?order=${order.orderNumber}&outcome=paid`,
      );
      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PAID);
    });

    it('believes SSLCommerz, not the form, about a payment that failed', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(paymentId, { kind: 'failed', reason: 'declined' });

      const response = await comeBack(paymentId, 'VALID');

      expect(response.status).toBe(303);
      expect(response.headers.location).toBe(`${RESULT}?order=${order.orderNumber}&outcome=failed`);
      expect((await attemptRow(paymentId)).status).toBe(PaymentTransactionStatus.FAILED);
      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PENDING);
    });

    it('confirms the order from the notification when the customer closed the browser', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(
        paymentId,
        completedOutcome('BANK-3', BigInt(order.totalPoysha), order.orderNumber),
      );

      const response = await notify(signedForm(paymentId));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ received: true });
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      });
    });

    it('confirms once when the return and two notifications arrive together', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(
        paymentId,
        completedOutcome('BANK-4', BigInt(order.totalPoysha), order.orderNumber),
      );

      const [back, first, second] = await Promise.all([
        comeBack(paymentId),
        notify(signedForm(paymentId)),
        notify(signedForm(paymentId)),
      ]);

      expect(back.headers.location).toBe(`${RESULT}?order=${order.orderNumber}&outcome=paid`);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect(await prisma.paymentTransaction.count()).toBe(1);
      expect(
        await prisma.orderEvent.count({
          where: { orderId: order.id, toStatus: OrderStatus.CONFIRMED },
        }),
      ).toBe(1);
      expect(gateway.refundCalls).toEqual([]);
    });

    it('leaves the attempt open when a notification is about a failed try', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(paymentId, { kind: 'failed', reason: 'declined' });

      expect((await notify(signedForm(paymentId))).status).toBe(200);
      expect((await attemptRow(paymentId)).status).toBe(PaymentTransactionStatus.PENDING);
    });

    it('refuses a notification signed with another password, and asks SSLCommerz nothing', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);

      const response = await notify(signedForm(paymentId, 'guessed'));

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('This payment notification could not be verified.');
      expect(gateway.queryCalls).toEqual([]);
      expect((await attemptRow(paymentId)).status).toBe(PaymentTransactionStatus.PENDING);
    });

    describe('paid after a first try had failed and closed the attempt', () => {
      const failThenPay = async (): Promise<{ orderId: string; paymentId: string }> => {
        const order = await place('SSLCOMMERZ');
        const paymentId = await openAttempt(order.id);
        gateway.scriptQuery(paymentId, { kind: 'failed', reason: 'declined' });
        await comeBack(paymentId, 'FAILED');
        expect(await attemptRow(paymentId)).toMatchObject({
          status: PaymentTransactionStatus.FAILED,
          failureReason: 'declined',
        });
        gateway.scriptQuery(
          paymentId,
          completedOutcome('BANK-LATE', BigInt(order.totalPoysha), order.orderNumber),
        );
        return { orderId: order.id, paymentId };
      };

      const expectPaid = async (orderId: string, paymentId: string): Promise<void> => {
        expect(await attemptRow(paymentId)).toMatchObject({
          status: PaymentTransactionStatus.CAPTURED,
          gatewayTransactionId: 'BANK-LATE',
          failureReason: null,
        });
        expect(await orderRow(orderId)).toMatchObject({
          status: OrderStatus.CONFIRMED,
          paymentStatus: PaymentStatus.PAID,
        });
      };

      it('confirms the order from the notification', async () => {
        const { orderId, paymentId } = await failThenPay();

        expect((await notify(signedForm(paymentId))).status).toBe(200);
        await expectPaid(orderId, paymentId);
      });

      it('confirms the order, and says so, when the customer comes back again', async () => {
        const { orderId, paymentId } = await failThenPay();

        expect((await comeBack(paymentId)).headers.location).toContain('outcome=paid');
        await expectPaid(orderId, paymentId);
      });

      it('confirms the order from the sweep when neither arrived', async () => {
        const { orderId, paymentId } = await failThenPay();

        await newSweeper().sweep();

        await expectPaid(orderId, paymentId);
      });

      it('confirms once when the notification, the return and the sweep all find it', async () => {
        const { orderId, paymentId } = await failThenPay();

        await Promise.all([
          notify(signedForm(paymentId)),
          comeBack(paymentId),
          newSweeper().sweep(),
        ]);

        await expectPaid(orderId, paymentId);
        expect(
          await prisma.orderEvent.count({ where: { orderId, toStatus: OrderStatus.CONFIRMED } }),
        ).toBe(1);
        expect(gateway.refundCalls).toEqual([]);
      });

      it('gives the money back when the order was cancelled in the meantime', async () => {
        const { orderId, paymentId } = await failThenPay();
        await prisma.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.CANCELLED },
        });
        expect(await comingBack(orderId)).toBe(0);
        gateway.nextRefund(refundPending('REF-LATE'));

        await newSweeper().sweep();

        expect((await attemptRow(paymentId)).status).toBe(PaymentTransactionStatus.CAPTURED);
        expect(gateway.refundCalls).toHaveLength(1);
        // The order never read PAID, so only this tells the customer their money is coming back.
        const { paymentStatus, totalPoysha } = await orderRow(orderId);
        expect(paymentStatus).not.toBe(PaymentStatus.PAID);
        expect(await comingBack(orderId)).toBe(Number(totalPoysha));
        expect(gateway.refundCalls[0]).toMatchObject({ transactionId: 'BANK-LATE' });
        expect((await orderRow(orderId)).status).toBe(OrderStatus.CANCELLED);
      });

      it('is no longer looked for by the sweep a day after the attempt closed', async () => {
        const { paymentId } = await failThenPay();
        await prisma.$executeRaw`
          UPDATE payment_transactions SET updated_at = now() - interval '25 hours'
          WHERE gateway_reference = ${paymentId}`;
        const asked = gateway.queryCalls.length;

        await newSweeper().sweep();

        expect(gateway.queryCalls).toHaveLength(asked);
      });
    });

    describe('a refund SSLCommerz accepts now and finishes later', () => {
      const payFor = async (): Promise<{ orderId: string; total: number }> => {
        const order = await place('SSLCOMMERZ');
        const paymentId = await openAttempt(order.id);
        gateway.scriptQuery(
          paymentId,
          completedOutcome('BANK-PAID', BigInt(order.totalPoysha), order.orderNumber),
        );
        await comeBack(paymentId);
        return { orderId: order.id, total: order.totalPoysha };
      };

      /** Every email that said money went back, once all detached sends are done. */
      const refundEmails = async (): Promise<{ to: string; body: string }[]> => {
        await settleDetachedWork();
        return emails.sent.filter(({ body }) => body.includes('ফেরত দেওয়া টাকা:'));
      };

      const refundRows = (orderId: string) =>
        prisma.paymentTransaction.findMany({ where: { orderId, direction: 'REFUND' } });

      const staffRefund = async (orderId: string, body: object = {}) => {
        const admin = await signIn('sslcommerz-admin@barakahbazaar.com.bd', UserRole.SUPER_ADMIN);
        const post = (path: string, payload: object) =>
          request(app.getHttpServer())
            .post(`/api/v1/admin/payments/${path}`)
            .set(headers(admin))
            .send(payload);
        return { post, response: await post(`orders/${orderId}/refund`, body) };
      };

      it('marks a cancelled order refunded only once the money has gone back', async () => {
        const { orderId, total } = await payFor();
        expect(await comingBack(orderId)).toBe(0);
        await prisma.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.CANCELLED },
        });
        // Owed, though the sweep has not asked for the refund yet.
        expect(await comingBack(orderId)).toBe(total);
        gateway.nextRefund(refundPending('REF-AUTO'));

        await newSweeper().sweep();

        expect(await refundRows(orderId)).toEqual([
          expect.objectContaining({
            status: PaymentTransactionStatus.PENDING,
            amountPoysha: BigInt(total),
            gatewayReference: 'refund:BANK-PAID',
            gatewayTransactionId: 'REF-AUTO',
          }),
        ]);
        expect((await orderRow(orderId)).paymentStatus).toBe(PaymentStatus.PAID);

        // Still on its way: asked about, never asked for a second time.
        await newSweeper().sweep();
        expect(gateway.refundQueryCalls).toEqual(['REF-AUTO']);
        expect(await comingBack(orderId)).toBe(total);
        expect(await refundEmails()).toEqual([]);
        expect(gateway.refundCalls).toHaveLength(1);
        expect((await orderRow(orderId)).paymentStatus).toBe(PaymentStatus.PAID);

        gateway.scriptRefundProgress('REF-AUTO', { kind: 'refunded' });
        await newSweeper().sweep();

        expect(await refundRows(orderId)).toEqual([
          expect.objectContaining({
            status: PaymentTransactionStatus.CAPTURED,
            gatewayTransactionId: 'REF-AUTO',
          }),
        ]);
        expect(await comingBack(orderId)).toBe(0);
        expect((await orderRow(orderId)).paymentStatus).toBe(PaymentStatus.REFUNDED);

        // Told once, when the money really went back, on a row that names the refund.
        await newSweeper().sweep();
        const told = await refundEmails();
        expect(told).toHaveLength(1);
        expect(told[0].to).toBe(CUSTOMER_EMAIL);
        expect(told[0].body).toContain('যে কার্ড বা অ্যাকাউন্ট থেকে দিয়েছিলেন');
        const [refund] = await refundRows(orderId);
        expect(
          await prisma.notification.findMany({
            where: { templateId: 'order.money_returned' },
            select: { channel: true, status: true, referenceType: true, referenceId: true },
          }),
        ).toEqual([
          { channel: 'EMAIL', status: 'SENT', referenceType: 'Refund', referenceId: refund.id },
        ]);
      });

      it('does the same for a full refund by staff, and refuses a second one meanwhile', async () => {
        const { orderId, total } = await payFor();
        gateway.nextRefund(refundPending('REF-STAFF'));

        const { post, response } = await staffRefund(orderId);

        expect(response.status).toBe(201);
        expect(response.body).toMatchObject({
          status: 'PENDING',
          amountPoysha: total,
          refundProgress: 'ON_ITS_WAY',
        });
        expect(await comingBack(orderId)).toBe(total);
        expect((await orderRow(orderId)).paymentStatus).toBe(PaymentStatus.PAID);
        const again = await post(`orders/${orderId}/refund`, {});
        expect(again.status).toBe(409);
        const byHand = await post(`refund-claims/${response.body.id}/resolve`, {
          outcome: 'not-refunded',
        });
        expect(byHand.status).toBe(409);
        expect(byHand.body.message).toBe(
          'The payment provider is still working on this refund. It is finished automatically.',
        );

        gateway.scriptRefundProgress('REF-STAFF', { kind: 'refunded' });
        await newSweeper().sweep();

        expect((await refundRows(orderId))[0].status).toBe(PaymentTransactionStatus.CAPTURED);
        expect((await orderRow(orderId)).paymentStatus).toBe(PaymentStatus.REFUNDED);
        expect(gateway.refundCalls).toHaveLength(1);
      });

      it('leaves an order PAID when staff gave back only part of it', async () => {
        const { orderId } = await payFor();
        gateway.nextRefund(refundPending('REF-PART'));
        await staffRefund(orderId, { amountPoysha: 100 });
        expect(await comingBack(orderId)).toBe(100);
        gateway.scriptRefundProgress('REF-PART', { kind: 'refunded' });
        expect(await refundEmails()).toEqual([]);

        await newSweeper().sweep();

        const told = await refundEmails();
        expect(told).toHaveLength(1);
        expect(told[0].body).toContain('ফেরত দেওয়া টাকা: ৳১.০০');
        expect(told[0].body).toContain('আপনার অর্ডার বাতিল হয়নি। এটি আগের মতোই চলছে।');

        expect((await refundRows(orderId))[0].status).toBe(PaymentTransactionStatus.CAPTURED);
        expect((await orderRow(orderId)).paymentStatus).toBe(PaymentStatus.PAID);
        expect(gateway.refundCalls).toHaveLength(1);
      });

      it('holds a refund SSLCommerz cancelled for a person, who may send it again', async () => {
        const { orderId } = await payFor();
        await prisma.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.CANCELLED },
        });
        gateway.nextRefund(refundPending('REF-1'));
        await newSweeper().sweep();
        const admin = await signIn('sslcommerz-boss@barakahbazaar.com.bd', UserRole.SUPER_ADMIN);
        const listed = async (refundProgress: string): Promise<string[]> => {
          const response = await request(app.getHttpServer())
            .get('/api/v1/admin/payments')
            .query({ refundProgress })
            .set(headers(admin));
          expect(response.status).toBe(200);
          const { items } = response.body as { items: { gatewayTransactionId: string }[] };
          return items.map((row) => row.gatewayTransactionId);
        };
        expect(await listed('ON_ITS_WAY')).toEqual(['REF-1']);
        expect(await listed('NEEDS_CHECK')).toEqual([]);
        gateway.scriptRefundProgress('REF-1', { kind: 'refused', reason: 'cancelled there' });

        await newSweeper().sweep();
        await newSweeper().sweep();

        expect(await listed('ON_ITS_WAY')).toEqual([]);
        expect(await listed('NEEDS_CHECK')).toEqual(['REF-1']);

        const [held] = await refundRows(orderId);
        expect(held).toMatchObject({
          status: PaymentTransactionStatus.PENDING,
          failureReason: 'cancelled there',
        });
        expect(gateway.refundQueryCalls).toEqual(['REF-1']);
        expect(gateway.refundCalls).toHaveLength(1);

        const resolved = await request(app.getHttpServer())
          .post(`/api/v1/admin/payments/refund-claims/${held.id}/resolve`)
          .set(headers(admin))
          .send({ outcome: 'not-refunded' });
        expect(resolved.status).toBe(200);
        gateway.nextRefund(refundPending('REF-2'));
        await newSweeper().sweep();

        expect(gateway.refundCalls).toHaveLength(2);
        expect((await refundRows(orderId))[0].gatewayTransactionId).toBe('REF-2');
        expect(await refundEmails()).toEqual([]);

        // Turned down again, and this time a person sends the money back at the provider.
        gateway.scriptRefundProgress('REF-2', { kind: 'refused', reason: 'cancelled there' });
        await newSweeper().sweep();
        const [again] = await refundRows(orderId);
        const settled = await request(app.getHttpServer())
          .post(`/api/v1/admin/payments/refund-claims/${again.id}/resolve`)
          .set(headers(admin))
          .send({ outcome: 'refunded', refundTransactionId: 'BY-HAND-1' });
        expect(settled.status).toBe(200);
        expect(await refundEmails()).toHaveLength(1);
      });
    });

    it('is never asked about a bKash attempt or charge left over from before', async () => {
      const order = await place('SSLCOMMERZ');
      const old = new Date(Date.now() - 10 * MINUTE_MS);
      const bkash = {
        orderId: order.id,
        method: 'BKASH',
        amountPoysha: 100n,
        createdAt: old,
      } as const;
      await prisma.paymentTransaction.createMany({
        data: [
          { ...bkash, gatewayReference: 'BKASH-OPEN' },
          {
            ...bkash,
            gatewayReference: 'BKASH-OWED',
            status: PaymentTransactionStatus.CAPTURED,
            gatewayTransactionId: 'TRX-OLD',
            capturedAt: old,
          },
        ],
      });

      await newSweeper().sweep();

      expect(gateway.queryCalls).toEqual([]);
      expect(gateway.refundCalls).toEqual([]);
    });

    it('cannot switch to cash once money was captured for it', async () => {
      const order = await place('SSLCOMMERZ');
      const paymentId = await openAttempt(order.id);
      await prisma.paymentTransaction.updateMany({
        where: { gatewayReference: paymentId },
        data: {
          status: PaymentTransactionStatus.CAPTURED,
          gatewayTransactionId: 'BANK-2',
          capturedAt: new Date(),
        },
      });

      const switched = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${order.id}/payment-method`)
        .set(headers())
        .send({ paymentMethod: 'CASH_ON_DELIVERY' });

      expect(switched.status).toBe(409);
      expect((await orderRow(order.id)).paymentMethod).toBe('SSLCOMMERZ');
    });
  });
});
