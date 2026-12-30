import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  AdminAuditLog,
  OrderStatus,
  PaymentMethod,
  PrismaClient,
  ProductVariant,
  UserRole,
} from '../src/infra/prisma/prisma-client';
import { AuthConstants } from '../src/modules/auth/auth.constants';
import { OrderDto } from '../src/modules/order/dto/order.dto';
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
import { clearStore, placeOrder, seedStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-staff-audit-suite-signing-secret-3232';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-staff-audit';
const PASSWORD = 'correct horse battery staple';
const CUSTOMER = 'audit-customer@barakahbazaar.com.bd';
const OPS = 'audit-ops@barakahbazaar.com.bd';
const MARKETING = 'audit-marketing@barakahbazaar.com.bd';

interface StaffSession {
  id: string;
  headers: Record<string, string>;
}

/**
 * Review decisions, cash and refunds leave an audit row naming the staff member, through the real
 * pipeline and a real transaction. A call that changed nothing leaves none.
 */
describe('Staff actions are audited (end to end)', () => {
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
    ({ variant } = await seedStore(prisma));
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
  });

  const signInStaff = async (email: string, role: UserRole): Promise<StaffSession> => {
    const user = await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return { id: user.id, headers: authHeaders(tokens.accessToken, DEVICE) };
  };

  const customerOrder = async (
    status: OrderStatus,
  ): Promise<{ order: OrderDto; tokens: TokenPair }> => {
    await seedVerifiedUser(prisma, { email: CUSTOMER, password: PASSWORD });
    const tokens = await loginAs(app, CUSTOMER, PASSWORD, DEVICE);
    const order = await placeOrder(
      app,
      { accessToken: tokens.accessToken, deviceId: DEVICE },
      { variantId: variant.id, quantity: 1 },
      'CASH_ON_DELIVERY',
    );
    await prisma.order.update({
      where: { id: order.id },
      data: { status, paymentMethod: PaymentMethod.CASH_ON_DELIVERY },
    });
    return { order, tokens };
  };

  const pendingReview = async (): Promise<string> => {
    const { order, tokens } = await customerOrder(OrderStatus.DELIVERED);
    const created = await request(app.getHttpServer())
      .post('/api/v1/reviews')
      .set(authHeaders(tokens.accessToken, DEVICE))
      .send({ orderItemId: order.items[0].id, rating: 4, body: 'Fresh.' });
    expect(created.status).toBe(201);
    return created.body.id as string;
  };

  const post = (
    path: string,
    staff: StaffSession,
    body: Record<string, unknown> = {},
  ): request.Test =>
    request(app.getHttpServer()).post(`/api/v1/admin/${path}`).set(staff.headers).send(body);

  const auditRows = (entityType: string): Promise<AdminAuditLog[]> =>
    prisma.adminAuditLog.findMany({ where: { entityType }, orderBy: { createdAt: 'asc' } });

  it('records who published a review, and nothing for the second attempt', async () => {
    const id = await pendingReview();
    const marketing = await signInStaff(MARKETING, UserRole.MARKETING);

    expect((await post(`reviews/${id}/publish`, marketing)).status).toBe(200);
    expect((await post(`reviews/${id}/publish`, marketing)).status).toBe(409);

    const rows = await auditRows('Review');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: marketing.id,
      actorEmail: MARKETING,
      actorRole: 'MARKETING',
      action: 'review.published',
      entityId: id,
      before: { status: 'PENDING' },
      after: {
        status: 'PUBLISHED',
        productId: variant.productId,
        rating: 4,
        moderationNote: null,
      },
    });
  });

  it('records who rejected a review, with the note', async () => {
    const id = await pendingReview();
    const marketing = await signInStaff(MARKETING, UserRole.MARKETING);

    const rejected = await post(`reviews/${id}/reject`, marketing, { note: 'Names a person.' });
    expect(rejected.status).toBe(200);

    const rows = await auditRows('Review');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: marketing.id,
      action: 'review.rejected',
      entityId: id,
      after: { status: 'REJECTED', moderationNote: 'Names a person.' },
    });
  });

  it('records who collected the cash and who refunded it', async () => {
    const { order } = await customerOrder(OrderStatus.DELIVERED);
    const ops = await signInStaff(OPS, UserRole.OPS);

    const cash = await post(`payments/orders/${order.id}/cash`, ops);
    expect(cash.status).toBe(201);
    const refund = await post(`payments/orders/${order.id}/refund`, ops);
    expect(refund.status).toBe(201);
    // Nothing is left to give back, so this one must not leave a row.
    expect((await post(`payments/orders/${order.id}/refund`, ops)).status).toBe(409);

    const rows = await auditRows('PaymentTransaction');
    expect(rows).toHaveLength(2);
    const facts = {
      orderId: order.id,
      orderNumber: order.orderNumber,
      method: 'CASH_ON_DELIVERY',
      amountPoysha: order.totalPoysha,
    };
    expect(rows[0]).toMatchObject({
      actorId: ops.id,
      actorEmail: OPS,
      actorRole: 'OPS',
      action: 'payment.cash_collected',
      entityId: cash.body.id,
      before: { orderPaymentStatus: 'PENDING' },
      after: { ...facts, orderPaymentStatus: 'PAID' },
    });
    expect(rows[1]).toMatchObject({
      actorId: ops.id,
      action: 'payment.refunded',
      entityId: refund.body.id,
      before: { orderPaymentStatus: 'PAID' },
      after: { ...facts, orderPaymentStatus: 'REFUNDED' },
    });
  });

  it('leaves no row when the role may not do it', async () => {
    const id = await pendingReview();
    const order = await prisma.order.findFirstOrThrow();
    const ops = await signInStaff(OPS, UserRole.OPS);
    const marketing = await signInStaff(MARKETING, UserRole.MARKETING);

    expect((await post(`reviews/${id}/publish`, ops)).status).toBe(403);
    expect((await post(`payments/orders/${order.id}/cash`, marketing)).status).toBe(403);
    expect((await post(`payments/orders/${order.id}/refund`, marketing)).status).toBe(403);

    expect(await auditRows('Review')).toHaveLength(0);
    expect(await auditRows('PaymentTransaction')).toHaveLength(0);
  });
});
