import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  Order,
  OrderStatus,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  PaymentTransaction,
  PaymentTransactionStatus,
  PrismaClient,
  UserRole,
} from '../src/infra/prisma/prisma-client';
import { AuthConstants, AuthTokens } from '../src/modules/auth/auth.constants';
import type { ReservationSweeper } from '../src/modules/order/reservation-sweeper.service';
import type { PaymentReconciliationSweeper } from '../src/modules/payment/payment-reconciliation.sweeper';
import { NotificationTokens } from '../src/modules/notification/notification.constants';
import { PaymentTokens } from '../src/modules/payment/payment.constants';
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
import { SeededStore, clearStore, placeBkashOrder, seedStore } from './support/order-fixtures';
import { FakeBkashGateway, completedOutcome, refundRefused } from './support/payment-fixtures';
import { RecordingSmsGateway } from './support/sms-fixtures';

// ConfigModule.forRoot() reads the environment when app.module.ts is imported, so everything
// is set at module scope, before the dynamic import inside beforeAll.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-bkash-payment-suite-signing-secret-32c';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

/**
 * Jest may run several spec files in one worker process and `process.env` is shared, so the
 * payment settings this suite switches on go back afterwards. The bKash credentials are
 * placeholders: the gateway is replaced by a fake, so nothing ever calls them.
 */
const PAYMENT_ENV = {
  PAYMENT_PROVIDER: 'bkash',
  PAYMENT_API_URL: 'https://bkash.invalid',
  PAYMENT_APP_KEY: 'e2e-app-key',
  PAYMENT_APP_SECRET: 'e2e-app-secret',
  PAYMENT_USERNAME: 'e2e-username',

  PAYMENT_PASSWORD: 'e2e-password',
  API_PUBLIC_BASE_URL: 'https://api.e2e.barakahbazaar.test',
} as const;

const originalPaymentEnv: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries(PAYMENT_ENV)) {
  originalPaymentEnv[key] = process.env[key];
  process.env[key] = value;
}

const PASSWORD = 'correct horse battery staple';
const DEVICE = 'device-e2e-bkash';
const RESULT = 'http://localhost:3000/checkout/payment-result';
const CALLBACK = '/api/v1/payments/bkash/callback';
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const REFUND_WAIT_MS = 5_000;
const REFUND_POLL_MS = 25;
const CUSTOMER_EMAIL = 'bkash-customer@barakahbazaar.com.bd';
const STAFF_EMAIL = 'bkash-ops@barakahbazaar.com.bd';
const STRANGER_EMAIL = 'bkash-stranger@barakahbazaar.com.bd';

/** The CONFIRMED text the customer reads (the default language is Bangla). */
const CONFIRMED_SMS_FRAGMENT = 'নিশ্চিত হয়েছে';
const CONFIRMED_TEMPLATE = 'order.confirmed';

interface Session {
  accessToken: string;
  deviceId: string;
}

/**
 * bKash Tokenized Checkout, end to end: a real Postgres, the real pipeline from the HTTP
 * request down, and a fake gateway that records every call it is asked to make.
 */
describe('bKash payment (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let reservationSweeper: ReservationSweeper;
  let reconciliationSweeper: PaymentReconciliationSweeper;
  let store: SeededStore;
  let session: Session;
  const gateway = new FakeBkashGateway();
  const sms = new RecordingSmsGateway();

  /** Staff sign in straight to a session here; MFA enrolment belongs to the identity suite. */
  const writeSettings = async (): Promise<void> => {
    const data = { staffMfaRequired: false };

    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
  };

  const signIn = async (email: string): Promise<Session> => {
    await seedVerifiedUser(prisma, { email, password: PASSWORD });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return { accessToken: tokens.accessToken, deviceId: DEVICE };
  };

  const headers = (who: Session = session): Record<string, string> =>
    authHeaders(who.accessToken, who.deviceId);

  /** A BKASH order for the signed-in customer, placed through the real API. */
  const placeOrder = (): ReturnType<typeof placeBkashOrder> =>
    placeBkashOrder(app, session, store.variant.id);

  const startPayment = (orderId: string, who: Session = session): request.Test =>
    request(app.getHttpServer()).post(`/api/v1/orders/${orderId}/payments`).set(headers(who));

  /** Starts a payment, expects 201, and returns the `paymentID` the fake issued for it. */
  const openAttempt = async (orderId: string): Promise<string> => {
    const started = await startPayment(orderId);
    expect(started.status).toBe(201);
    return gateway.latestPaymentId();
  };

  const callback = (paymentId: string, status = 'success'): request.Test =>
    request(app.getHttpServer()).get(CALLBACK).query({ paymentID: paymentId, status });

  const resultUrl = (orderNumber: string, outcome: string): string =>
    `${RESULT}?order=${orderNumber}&outcome=${outcome}`;

  const orderRow = (id: string): Promise<Order> =>
    prisma.order.findUniqueOrThrow({ where: { id } });

  const ledger = (orderId: string): Promise<PaymentTransaction[]> =>
    prisma.paymentTransaction.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } });

  const confirmedEvents = (orderId: string): Promise<number> =>
    prisma.orderEvent.count({ where: { orderId, toStatus: OrderStatus.CONFIRMED } });

  /** The channels the confirmation was recorded on: one SMS and one email, each only once. */
  const confirmedNotifications = async (orderId: string): Promise<string[]> => {
    const rows = await prisma.notification.findMany({
      where: { referenceId: orderId, templateId: CONFIRMED_TEMPLATE },
      select: { channel: true },
    });
    return rows.map(({ channel }) => channel).sort((a, b) => a.localeCompare(b));
  };

  const confirmedMessagesFor = (orderNumber: string): number =>
    sms.sent.filter(
      (sent) => sent.body.includes(orderNumber) && sent.body.includes(CONFIRMED_SMS_FRAGMENT),
    ).length;

  /** Moves the order's stock hold so it ends `msFromNow` from now (negative: already over). */
  const setHoldEnd = async (orderId: string, msFromNow: number): Promise<void> => {
    await prisma.stockReservation.updateMany({
      where: { referenceType: 'Order', referenceId: orderId },
      data: { expiresAt: new Date(Date.now() + msFromNow) },
    });
  };

  /**
   * The callback refunds detached (M-8), after the redirect is answered. Waits until bKash was
   * asked for `calls` refunds and no refund claim on the order is still PENDING. The calls are read
   * first: a claim made while the claims were being counted would otherwise be missed.
   */
  const refundsSettled = async (orderId: string, calls = 1): Promise<void> => {
    const deadline = Date.now() + REFUND_WAIT_MS;

    for (;;) {
      const wasAsked = gateway.refundCalls.length >= calls;
      const claims = await prisma.paymentTransaction.count({
        where: {
          orderId,
          direction: PaymentDirection.REFUND,
          status: PaymentTransactionStatus.PENDING,
        },
      });
      if (wasAsked && claims === 0) {
        return;
      }
      if (Date.now() > deadline) {
        throw new Error(`The refund for order ${orderId} did not settle in ${REFUND_WAIT_MS} ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, REFUND_POLL_MS));
    }
  };

  /** Waits until bKash was asked for `calls` refunds, however they were started. */
  const bkashAskedForRefunds = async (calls: number): Promise<void> => {
    const deadline = Date.now() + REFUND_WAIT_MS;

    while (gateway.refundCalls.length < calls) {
      if (Date.now() > deadline) {
        throw new Error(`bKash was not asked for ${calls} refunds in ${REFUND_WAIT_MS} ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, REFUND_POLL_MS));
    }
  };

  const holdEnd = async (orderId: string): Promise<Date> =>
    (
      await prisma.stockReservation.findFirstOrThrow({
        where: { referenceType: 'Order', referenceId: orderId },
      })
    ).expiresAt;

  beforeAll(async () => {
    if (!(await isTestDatabaseReachable())) {
      throw new Error(DATABASE_UNREACHABLE_MESSAGE);
    }

    suiteLock = await acquireDatabaseSuiteLock();
    applyMigrations();
    prisma = testPrisma();

    const { AppModule } = await import('../src/app.module');
    const { ReservationSweeper: ReservationSweeperClass } =
      await import('../src/modules/order/reservation-sweeper.service');
    const { PaymentReconciliationSweeper: ReconciliationSweeperClass } =
      await import('../src/modules/payment/payment-reconciliation.sweeper');

    // The notification module binds its own SMS gateway, apart from auth's: both are replaced,
    // so the CONFIRMED message an order sends lands in the same recorder.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentTokens.PaymentGateway)
      .useValue(gateway)
      .overrideProvider(AuthTokens.SmsGateway)
      .useValue(sms)
      .overrideProvider(NotificationTokens.SmsGateway)
      .useValue(sms)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    await app.listen(0);

    reservationSweeper = app.get(ReservationSweeperClass);
    reconciliationSweeper = app.get(ReconciliationSweeperClass);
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
    await writeSettings();
    await clearStore(prisma);
    gateway.reset();
    sms.reset();

    store = await seedStore(prisma);
    session = await signIn(CUSTOMER_EMAIL);
  });

  describe('paying for an order', () => {
    it('starts a payment, then a success callback confirms the order as paid and sends the CONFIRMED SMS', async () => {
      const order = await placeOrder();
      const total = BigInt(order.totalPoysha);

      const started = await startPayment(order.id);

      expect(started.status).toBe(201);
      expect(started.body).toEqual({
        redirectUrl: 'https://pay.bkash.example/checkout/PAYID-1',
        expiresInSeconds: 900,
      });
      expect(gateway.createCalls).toEqual([
        {
          amountPoysha: total,
          orderNumber: order.orderNumber,
          callbackUrl: 'https://api.e2e.barakahbazaar.test/api/v1/payments/bkash/callback',
          notifyUrl: null,
          payerReference: order.orderNumber,
          customer: {
            name: 'Rahim Uddin',
            phone: '+8801712345678',
            email: 'bkash-customer@barakahbazaar.com.bd',
            address: 'House 12, Road 4',
            city: 'Dhaka',
            postCode: null,
          },
        },
      ]);
      const [pending] = await ledger(order.id);
      expect(pending).toMatchObject({
        status: PaymentTransactionStatus.PENDING,
        gatewayReference: 'PAYID-1',
        amountPoysha: total,
      });

      gateway.scriptExecute('PAYID-1', completedOutcome('TRX-1', total, order.orderNumber));
      const landed = await callback('PAYID-1');

      expect(landed.status).toBe(302);
      expect(landed.headers.location).toBe(resultUrl(order.orderNumber, 'paid'));
      expect(gateway.executeCalls).toEqual(['PAYID-1']);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: PaymentMethod.BKASH,
      });
      const [captured] = await ledger(order.id);
      expect(captured).toMatchObject({
        status: PaymentTransactionStatus.CAPTURED,
        gatewayTransactionId: 'TRX-1',
        amountPoysha: total,
      });
      expect(confirmedMessagesFor(order.orderNumber)).toBe(1);
      expect(sms.latestTo('+8801712345678').body).toBe(
        `অর্ডার ${order.orderNumber} নিশ্চিত হয়েছে।`,
      );
    });

    it('extends the stock hold by the attempt window when a payment starts', async () => {
      const order = await placeOrder();
      await setHoldEnd(order.id, MINUTE_MS);

      await openAttempt(order.id);

      const extended = (await holdEnd(order.id)).getTime();
      expect(extended).toBeGreaterThan(Date.now() + 14 * MINUTE_MS);
      expect(extended).toBeLessThanOrEqual(Date.now() + 15 * MINUTE_MS);
    });
  });

  describe('a payment that does not complete', () => {
    it('answers outcome=failed for a failure callback, leaves the order PLACED, and a second attempt succeeds', async () => {
      const order = await placeOrder();
      const first = await openAttempt(order.id);
      gateway.scriptQuery(first, { kind: 'failed', reason: 'Customer declined' });

      const failed = await callback(first, 'failure');

      expect(failed.status).toBe(302);
      expect(failed.headers.location).toBe(resultUrl(order.orderNumber, 'failed'));
      expect(gateway.executeCalls).toEqual([]);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.PLACED,
        paymentStatus: PaymentStatus.PENDING,
      });
      expect((await ledger(order.id))[0]).toMatchObject({
        status: PaymentTransactionStatus.FAILED,
        failureReason: 'Customer declined',
      });

      const second = await openAttempt(order.id);
      expect(second).toBe('PAYID-2');
      gateway.scriptExecute(
        second,
        completedOutcome('TRX-2', BigInt(order.totalPoysha), order.orderNumber),
      );
      const paid = await callback(second);

      expect(paid.headers.location).toBe(resultUrl(order.orderNumber, 'paid'));
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      });
    });

    it('answers outcome=cancelled when the customer backs out on the bKash page', async () => {
      const order = await placeOrder();
      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(paymentId, { kind: 'cancelled', reason: 'Customer cancelled' });

      const landed = await callback(paymentId, 'cancel');

      expect(landed.headers.location).toBe(resultUrl(order.orderNumber, 'cancelled'));
      expect((await ledger(order.id))[0].status).toBe(PaymentTransactionStatus.CANCELLED);
      expect((await orderRow(order.id)).status).toBe(OrderStatus.PLACED);
    });

    it('never takes the browser at its word: status=success while bKash says failed confirms nothing', async () => {
      const order = await placeOrder();
      const paymentId = await openAttempt(order.id);
      gateway.scriptExecute(paymentId, { kind: 'failed', reason: 'Insufficient balance' });

      const landed = await callback(paymentId, 'success');

      expect(landed.headers.location).toBe(resultUrl(order.orderNumber, 'failed'));
      expect(gateway.executeCalls).toEqual([paymentId]);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.PLACED,
        paymentStatus: PaymentStatus.PENDING,
      });
      expect((await ledger(order.id))[0].status).toBe(PaymentTransactionStatus.FAILED);
      expect(confirmedMessagesFor(order.orderNumber)).toBe(0);
    });

    it('answers outcome=failed for an unknown paymentID and changes nothing', async () => {
      const order = await placeOrder();
      await openAttempt(order.id);

      const landed = await callback('PAYID-NOBODY', 'success');

      expect(landed.status).toBe(302);
      expect(landed.headers.location).toBe(`${RESULT}?outcome=failed`);
      expect(gateway.executeCalls).toEqual([]);
      expect(gateway.queryCalls).toEqual([]);
      expect((await orderRow(order.id)).status).toBe(OrderStatus.PLACED);
      expect((await ledger(order.id)).map((row) => row.status)).toEqual([
        PaymentTransactionStatus.PENDING,
      ]);
    });
  });

  describe('a success callback replayed', () => {
    const expectSettledOnce = async (order: { id: string; orderNumber: string }): Promise<void> => {
      const rows = await ledger(order.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe(PaymentTransactionStatus.CAPTURED);
      expect(await confirmedEvents(order.id)).toBe(1);
      expect(await confirmedNotifications(order.id)).toEqual(['EMAIL', 'SMS']);
      expect(confirmedMessagesFor(order.orderNumber)).toBe(1);
      expect(gateway.refundCalls).toEqual([]);
    };

    it('gives the same redirect again, with one CAPTURED row, one order event, one SMS and one email', async () => {
      const order = await placeOrder();
      const paymentId = await openAttempt(order.id);
      gateway.scriptExecute(
        paymentId,
        completedOutcome('TRX-4', BigInt(order.totalPoysha), order.orderNumber),
      );

      const first = await callback(paymentId);
      const second = await callback(paymentId);

      expect(first.headers.location).toBe(resultUrl(order.orderNumber, 'paid'));
      expect(second.headers.location).toBe(first.headers.location);
      expect(gateway.executeCalls).toEqual([paymentId]);
      await expectSettledOnce(order);
    });

    it('settles once when the callback is hit twice at the same moment', async () => {
      const order = await placeOrder();
      const paymentId = await openAttempt(order.id);
      gateway.scriptExecute(
        paymentId,
        completedOutcome('TRX-4B', BigInt(order.totalPoysha), order.orderNumber),
      );

      const [first, second] = await Promise.all([callback(paymentId), callback(paymentId)]);

      expect(first.headers.location).toBe(resultUrl(order.orderNumber, 'paid'));
      expect(second.headers.location).toBe(first.headers.location);
      await expectSettledOnce(order);
    });
  });

  describe('money that arrives for an order that can no longer keep it', () => {
    it('refunds a late success on an order the hold sweeper cancelled, and marks it REFUNDED', async () => {
      const order = await placeOrder();
      const total = BigInt(order.totalPoysha);
      const paymentId = await openAttempt(order.id);
      await setHoldEnd(order.id, -MINUTE_MS);

      await reservationSweeper.sweep();
      expect((await orderRow(order.id)).status).toBe(OrderStatus.CANCELLED);

      gateway.scriptExecute(paymentId, completedOutcome('TRX-5', total, order.orderNumber));
      const landed = await callback(paymentId);

      expect(landed.status).toBe(302);
      expect(landed.headers.location).toBe(resultUrl(order.orderNumber, 'failed'));
      await refundsSettled(order.id);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
      });
      const [charge, refund] = await ledger(order.id);
      expect(charge).toMatchObject({
        direction: PaymentDirection.CHARGE,
        status: PaymentTransactionStatus.CAPTURED,
        gatewayTransactionId: 'TRX-5',
      });
      expect(refund).toMatchObject({
        direction: PaymentDirection.REFUND,
        status: PaymentTransactionStatus.CAPTURED,
        gatewayReference: 'refund:TRX-5',
        gatewayTransactionId: 'REFUND-1',
        amountPoysha: total,
      });
      expect(gateway.refundCalls).toEqual([
        { amountPoysha: total, originalReference: paymentId, transactionId: 'TRX-5' },
      ]);
      expect(confirmedMessagesFor(order.orderNumber)).toBe(0);
    });

    it('lets the reconciliation sweep give the money back when the first refund was refused', async () => {
      const order = await placeOrder();
      const total = BigInt(order.totalPoysha);
      const paymentId = await openAttempt(order.id);
      await setHoldEnd(order.id, -MINUTE_MS);
      await reservationSweeper.sweep();
      gateway.scriptExecute(paymentId, completedOutcome('TRX-5B', total, order.orderNumber));
      gateway.nextRefund(refundRefused('bKash is busy'));

      await callback(paymentId);
      await refundsSettled(order.id);

      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.PENDING,
      });
      expect((await ledger(order.id)).map((row) => row.direction)).toEqual([
        PaymentDirection.CHARGE,
      ]);

      await reconciliationSweeper.sweep();

      expect(gateway.refundCalls).toHaveLength(2);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
      });
      const refunds = (await ledger(order.id)).filter(
        (row) => row.direction === PaymentDirection.REFUND,
      );
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({
        status: PaymentTransactionStatus.CAPTURED,
        gatewayReference: 'refund:TRX-5B',
      });
    });

    it('switches to cash on delivery with 200, extends the hold, and takes the old attempt as payment when it later completes', async () => {
      const order = await placeOrder();
      const total = BigInt(order.totalPoysha);
      const paymentId = await openAttempt(order.id);
      await setHoldEnd(order.id, 2 * MINUTE_MS);

      const switched = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${order.id}/payment-method`)
        .set(headers())
        .send({ paymentMethod: 'CASH_ON_DELIVERY' });

      expect(switched.status).toBe(200);
      expect(switched.body).toMatchObject({
        id: order.id,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        status: OrderStatus.PLACED,
      });
      expect((await holdEnd(order.id)).getTime()).toBeGreaterThan(Date.now() + 167 * HOUR_MS);

      gateway.scriptExecute(paymentId, completedOutcome('TRX-6', total, order.orderNumber));
      const landed = await callback(paymentId);

      expect(landed.headers.location).toBe(resultUrl(order.orderNumber, 'paid'));
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentMethod: PaymentMethod.BKASH,
        paymentStatus: PaymentStatus.PAID,
      });
      expect(await ledger(order.id)).toEqual([
        expect.objectContaining({
          status: PaymentTransactionStatus.CAPTURED,
          gatewayTransactionId: 'TRX-6',
        }),
      ]);
      expect(gateway.refundCalls).toHaveLength(0);
      expect(confirmedMessagesFor(order.orderNumber)).toBe(1);
    });

    // Ruling R19: a mismatched completion is still money bKash took. The attempt is captured at
    // the amount bKash reported and that amount is refunded at once; the order is never confirmed.
    it.each([
      [
        'amount',
        'TRX-7A',
        1n,
        (total: bigint, number: string) => completedOutcome('TRX-7A', total + 1n, number),
      ],
      [
        'currency',
        'TRX-7B',
        0n,
        (total: bigint, number: string) => completedOutcome('TRX-7B', total, number, 'USD'),
      ],
      [
        'order number',
        'TRX-7C',
        0n,
        (total: bigint, number: string) => completedOutcome('TRX-7C', total, `${number}-X`),
      ],
    ])(
      'captures what bKash took and refunds it at once, never confirming the order, when bKash completes a different %s',
      async (_label, transactionId, extraPoysha, outcomeFor) => {
        const order = await placeOrder();
        const total = BigInt(order.totalPoysha);
        const taken = total + extraPoysha;
        const paymentId = await openAttempt(order.id);
        gateway.scriptExecute(paymentId, outcomeFor(total, order.orderNumber));

        const landed = await callback(paymentId);

        expect(landed.status).toBe(302);
        expect(landed.headers.location).toBe(resultUrl(order.orderNumber, 'failed'));
        await refundsSettled(order.id);
        expect(await orderRow(order.id)).toMatchObject({
          status: OrderStatus.PLACED,
          paymentStatus: PaymentStatus.PENDING,
        });
        const rows = await ledger(order.id);
        expect(rows).toHaveLength(2);
        const [charge, refund] = rows;
        expect(charge).toMatchObject({
          direction: PaymentDirection.CHARGE,
          status: PaymentTransactionStatus.CAPTURED,
          gatewayTransactionId: transactionId,
          amountPoysha: taken,
          failureReason: 'bKash completed a different amount or order.',
        });
        expect(refund).toMatchObject({
          direction: PaymentDirection.REFUND,
          status: PaymentTransactionStatus.CAPTURED,
          gatewayReference: `refund:${transactionId}`,
          gatewayTransactionId: 'REFUND-1',
          amountPoysha: taken,
        });
        expect(gateway.refundCalls).toEqual([
          { amountPoysha: taken, originalReference: paymentId, transactionId },
        ]);
        expect(await confirmedEvents(order.id)).toBe(0);
        expect(confirmedMessagesFor(order.orderNumber)).toBe(0);
      },
    );
  });

  describe('a refund the callback starts runs after the redirect (M-8)', () => {
    it('answers the redirect while bKash is still refunding, and the refund then completes', async () => {
      const order = await placeOrder();
      const total = BigInt(order.totalPoysha);
      const paymentId = await openAttempt(order.id);
      await setHoldEnd(order.id, -MINUTE_MS);
      await reservationSweeper.sweep();
      gateway.scriptExecute(paymentId, completedOutcome('TRX-M8', total, order.orderNumber));
      const finishRefund = gateway.holdNextRefund();

      const landed = await callback(paymentId);

      expect(landed.status).toBe(302);
      expect(landed.headers.location).toBe(resultUrl(order.orderNumber, 'failed'));
      // The redirect is already answered; the detached refund claims, then reaches bKash.
      await bkashAskedForRefunds(1);
      const [, claim] = await ledger(order.id);
      expect(claim).toMatchObject({
        direction: PaymentDirection.REFUND,
        status: PaymentTransactionStatus.PENDING,
        gatewayReference: 'refund:TRX-M8',
      });

      finishRefund();
      await refundsSettled(order.id);

      expect(gateway.refundCalls).toHaveLength(1);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
      });
    });
  });

  describe('the attempt cap (M-10)', () => {
    it('opens five attempts on one order, then answers 409 to the sixth without calling bKash', async () => {
      const order = await placeOrder();

      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await startPayment(order.id)).status).toBe(201);
      }
      const sixth = await startPayment(order.id);

      expect(sixth.status).toBe(409);
      expect(sixth.body.message).toBe(
        'This order has reached its limit of online payment attempts. Try again later, or switch it to cash on delivery.',
      );
      expect(gateway.createCalls).toHaveLength(5);
      expect(await ledger(order.id)).toHaveLength(5);
    });

    it('counts only the last 24 hours on the database clock', async () => {
      const order = await placeOrder();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await openAttempt(order.id);
      }
      await prisma.paymentTransaction.updateMany({
        where: { orderId: order.id },
        data: { createdAt: new Date(Date.now() - 25 * HOUR_MS) },
      });

      expect((await startPayment(order.id)).status).toBe(201);
      expect(gateway.createCalls).toHaveLength(6);
    });
  });

  describe('staff confirming a bKash order (M-13)', () => {
    const transition = async (orderId: string, status: OrderStatus): Promise<request.Response> => {
      const staff = await seedVerifiedUser(prisma, {
        email: STAFF_EMAIL,
        password: PASSWORD,
        role: UserRole.OPS,
      });
      const tokens = await loginAs(app, staff.email, PASSWORD, DEVICE);

      return request(app.getHttpServer())
        .patch(`/api/v1/admin/orders/${orderId}/status`)
        .set(authHeaders(tokens.accessToken, DEVICE))
        .send({ status });
    };

    it('answers 409 to PLACED → CONFIRMED on an unpaid bKash order and moves nothing', async () => {
      const order = await placeOrder();

      const response = await transition(order.id, OrderStatus.CONFIRMED);

      expect(response.status).toBe(409);
      expect(response.body.message).toBe(
        'An order paid online is confirmed when its payment arrives. Wait for the payment, or have the customer switch it to cash on delivery.',
      );
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.PLACED,
        paymentStatus: PaymentStatus.PENDING,
      });
      expect(await confirmedEvents(order.id)).toBe(0);
    });

    it('still confirms it through the payment itself', async () => {
      const order = await placeOrder();
      const paymentId = await openAttempt(order.id);
      gateway.scriptExecute(
        paymentId,
        completedOutcome('TRX-M13', BigInt(order.totalPoysha), order.orderNumber),
      );

      await callback(paymentId);

      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      });
    });

    it('lets staff confirm a cash on delivery order as before', async () => {
      const order = await placeOrder();
      const switched = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${order.id}/payment-method`)
        .set(headers())
        .send({ paymentMethod: 'CASH_ON_DELIVERY' });
      expect(switched.status).toBe(200);

      const response = await transition(order.id, OrderStatus.CONFIRMED);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ id: order.id, status: OrderStatus.CONFIRMED });
    });
  });

  describe('the sweepers', () => {
    it('settles an attempt whose callback never came, once it is old enough to ask about', async () => {
      const order = await placeOrder();
      const paymentId = await openAttempt(order.id);
      gateway.scriptQuery(
        paymentId,
        completedOutcome('TRX-8', BigInt(order.totalPoysha), order.orderNumber),
      );

      await reconciliationSweeper.sweep();
      expect(gateway.queryCalls).toEqual([]);

      await prisma.paymentTransaction.updateMany({
        where: { orderId: order.id },
        data: { createdAt: new Date(Date.now() - 5 * MINUTE_MS) },
      });
      await reconciliationSweeper.sweep();

      expect(gateway.queryCalls).toEqual([paymentId]);
      expect(gateway.executeCalls).toEqual([]);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      });
      expect((await ledger(order.id))[0]).toMatchObject({
        status: PaymentTransactionStatus.CAPTURED,
        gatewayTransactionId: 'TRX-8',
      });
      expect(confirmedMessagesFor(order.orderNumber)).toBe(1);
    });

    // Ruling R17: a paid bKash order the customer cancels keeps no money. The sweep refunds the
    // whole charge on its own; nobody has to press refund.
    it('refunds a paid order in full once the customer cancels it, and marks it REFUNDED', async () => {
      const order = await placeOrder();
      const total = BigInt(order.totalPoysha);
      const paymentId = await openAttempt(order.id);
      gateway.scriptExecute(paymentId, completedOutcome('TRX-8C', total, order.orderNumber));
      await callback(paymentId);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      });

      const cancelled = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${order.id}/cancel`)
        .set(headers())
        .send({ reason: 'Changed my mind' });

      expect(cancelled.status).toBe(200);
      expect(cancelled.body).toMatchObject({ id: order.id, status: OrderStatus.CANCELLED });
      expect(gateway.refundCalls).toEqual([]);

      await reconciliationSweeper.sweep();

      expect(gateway.refundCalls).toEqual([
        { amountPoysha: total, originalReference: paymentId, transactionId: 'TRX-8C' },
      ]);
      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
      });
      const rows = await ledger(order.id);
      expect(rows).toHaveLength(2);
      expect(rows[1]).toMatchObject({
        direction: PaymentDirection.REFUND,
        method: PaymentMethod.BKASH,
        status: PaymentTransactionStatus.CAPTURED,
        gatewayReference: 'refund:TRX-8C',
        gatewayTransactionId: 'REFUND-1',
        amountPoysha: total,
      });
    });

    it('never cancels a PAID order whose hold has run out', async () => {
      const order = await placeOrder();
      const paymentId = await openAttempt(order.id);
      gateway.scriptExecute(
        paymentId,
        completedOutcome('TRX-8B', BigInt(order.totalPoysha), order.orderNumber),
      );
      await callback(paymentId);
      await setHoldEnd(order.id, -MINUTE_MS);

      await reservationSweeper.sweep();

      expect(await orderRow(order.id)).toMatchObject({
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
      });
    });
  });

  describe('who may pay, and when bKash is off', () => {
    it("answers 404 for another customer's order and never calls bKash", async () => {
      const order = await placeOrder();
      const stranger = await signIn(STRANGER_EMAIL);

      const response = await startPayment(order.id, stranger);

      expect(response.status).toBe(404);
      expect(response.body.message).toBe('Order was not found.');
      expect(gateway.createCalls).toEqual([]);
      expect(await ledger(order.id)).toEqual([]);
    });

    it('answers 503 when PAYMENT_PROVIDER is noop and never calls bKash', async () => {
      const order = await placeOrder();
      const config: { get: (key: string, ...rest: unknown[]) => unknown } = app.get(ConfigService);
      const realGet = config.get.bind(config);
      const spy = jest
        .spyOn(config, 'get')
        .mockImplementation((key: string, ...rest: unknown[]) =>
          key === 'PAYMENT_PROVIDER' ? 'noop' : realGet(key, ...rest),
        );

      try {
        const response = await startPayment(order.id);

        expect(response.status).toBe(503);
        expect(response.body.message).toBe('Online payment is not available right now.');
      } finally {
        spy.mockRestore();
      }
      expect(gateway.createCalls).toEqual([]);
      expect(await ledger(order.id)).toEqual([]);
    });
  });
});
