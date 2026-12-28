import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  InventoryBatch,
  Order,
  Prisma,
  PrismaClient,
  ProductVariant,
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
import { clearStore, placeOrder, seedStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-dashboard-profit-suite-signing-secret';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-dashboard-profit';
const PASSWORD = 'correct horse battery staple';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const ago = (days: number, hours = 0): Date =>
  new Date(Date.now() - days * DAY_MS - hours * HOUR_MS);

/**
 * The profit estimate over HTTP and a real database: where a unit's cost comes from, what counts as
 * revenue, and that nobody but the owner may read it.
 */
describe('Dashboard profit (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let hub: Warehouse;
  let variant: ProductVariant;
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
    ({ hub, variant } = await seedStore(prisma));
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    ({ id: customerId } = await seedVerifiedUser(prisma, {
      email: 'profit-buyer@barakahbazaar.com.bd',
      password: PASSWORD,
    }));
  });

  const signIn = async (role: UserRole): Promise<Record<string, string>> => {
    const email = `profit-${role.toLowerCase().replace('_', '-')}@barakahbazaar.com.bd`;
    if ((await prisma.user.count({ where: { email } })) === 0) {
      await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    }
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
  };

  const get = (section: string, headers: Record<string, string>): request.Test =>
    request(app.getHttpServer()).get(`/api/v1/admin/dashboard/${section}`).set(headers);

  interface ProfitBody {
    revenuePoysha: number;
    costPoysha: number;
    profitPoysha: number;
    coveragePercent: number | null;
  }

  const read = async (range = '7d'): Promise<ProfitBody> => {
    const response = await get(`profit?range=${range}`, await signIn(UserRole.SUPER_ADMIN));
    expect(response.status).toBe(200);
    const { period, ...figures } = response.body as ProfitBody & { period: { range: string } };
    expect(period.range).toBe(range);
    return figures;
  };

  /** A delivery to the hub. Later ones expire later, so dispatch draws on them last. */
  const seedBatch = async (
    quantity: number,
    unitCostPoysha: bigint | null,
    expiresInDays = 30,
  ): Promise<InventoryBatch> =>
    await prisma.inventoryBatch.create({
      data: {
        warehouseId: hub.id,
        variantId: variant.id,
        quantity,
        unitCostPoysha,
        receivedAt: ago(1),
        expiresAt: ago(-expiresInDays),
      },
    });

  /** An order delivered an hour ago, its units drawn from `takes`. */
  const seedDelivered = async (
    takes: { batch: InventoryBatch | null; quantity: number }[],
    overrides: Partial<Prisma.OrderUncheckedCreateInput> = {},
  ): Promise<Order> => {
    orderCount += 1;
    const quantity = takes.reduce((sum, take) => sum + take.quantity, 0);
    const lineTotalPoysha = variant.pricePoysha * BigInt(quantity);
    const order = await prisma.order.create({
      data: {
        orderNumber: `BB-PROFIT-${orderCount}`,
        userId: customerId,
        warehouseId: hub.id,
        status: 'DELIVERED',
        paymentMethod: 'CASH_ON_DELIVERY',
        paymentStatus: 'PAID',
        recipientName: 'Rahim Uddin',
        phone: '+8801712345678',
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 12, Road 4',
        subtotalPoysha: lineTotalPoysha,
        totalPoysha: lineTotalPoysha,
        placedAt: ago(0, 5),
        deliveredAt: ago(0, 1),
        items: {
          create: [
            {
              variantId: variant.id,
              sku: variant.sku,
              productNameEn: 'x',
              productNameBn: 'x',
              variantNameEn: variant.nameEn,
              quantity,
              unitPricePoysha: variant.pricePoysha,
              lineTotalPoysha,
            },
          ],
        },
        ...overrides,
      },
    });
    await prisma.stockMovement.createMany({
      data: takes.map((take) => ({
        warehouseId: hub.id,
        variantId: variant.id,
        batchId: take.batch?.id ?? null,
        delta: -take.quantity,
        reason: 'SALE',
        referenceType: 'Order',
        referenceId: order.id,
      })),
    });
    return order;
  };

  it('costs a real order from the batches its dispatch drew on', async () => {
    await seedBatch(1, 9_000n, 5);
    await seedBatch(10, 11_000n, 20);
    const buyer = await loginAs(app, 'profit-buyer@barakahbazaar.com.bd', PASSWORD, DEVICE);
    const order = await placeOrder(
      app,
      { accessToken: buyer.accessToken, deviceId: DEVICE },
      { variantId: variant.id, quantity: 3 },
      'CASH_ON_DELIVERY',
    );
    const ops = await signIn(UserRole.OPS);
    for (const status of ['CONFIRMED', 'PICKING', 'DISPATCHED']) {
      const moved = await request(app.getHttpServer())
        .patch(`/api/v1/admin/orders/${order.id}/status`)
        .set(ops)
        .send({ status });
      expect([status, moved.status]).toEqual([status, 200]);
    }

    const sold = await prisma.stockMovement.findMany({
      where: { referenceId: order.id, reason: 'SALE' },
      orderBy: { delta: 'desc' },
      select: { delta: true, referenceType: true, batch: { select: { unitCostPoysha: true } } },
    });
    expect(sold).toEqual([
      { delta: -1, referenceType: 'Order', batch: { unitCostPoysha: 9_000n } },
      { delta: -2, referenceType: 'Order', batch: { unitCostPoysha: 11_000n } },
    ]);
    // On its way is not delivered.
    expect((await read()).coveragePercent).toBeNull();

    const delivered = await request(app.getHttpServer())
      .patch(`/api/v1/admin/orders/${order.id}/status`)
      .set(ops)
      .send({ status: 'DELIVERED' });
    expect(delivered.status).toBe(200);

    expect(await read()).toEqual({
      revenuePoysha: 45_000,
      costPoysha: 31_000,
      profitPoysha: 14_000,
      coveragePercent: 100,
    });
  });

  it('lets a unit of unknown cost lower the coverage, not the cost', async () => {
    const costed = await seedBatch(10, 9_000n);
    const uncosted = await seedBatch(10, null);
    await seedDelivered([
      { batch: costed, quantity: 2 },
      { batch: uncosted, quantity: 1 },
      { batch: null, quantity: 1 },
    ]);

    expect(await read()).toEqual({
      revenuePoysha: 60_000,
      costPoysha: 18_000,
      profitPoysha: 42_000,
      coveragePercent: 50,
    });
  });

  it('counts a free unit as one whose cost is known', async () => {
    await seedDelivered([{ batch: await seedBatch(5, 0n), quantity: 1 }]);

    expect(await read()).toMatchObject({ costPoysha: 0, coveragePercent: 100 });
  });

  it('leaves the delivery fee out, and takes off discounts and refunds', async () => {
    const batch = await seedBatch(10, 9_000n);
    const order = await seedDelivered([{ batch, quantity: 2 }], {
      deliveryFeePoysha: 6_000n,
      discountPoysha: 2_000n,
      totalPoysha: 34_000n,
    });
    await prisma.paymentTransaction.createMany({
      data: (['CAPTURED', 'PENDING'] as const).map((status) => ({
        orderId: order.id,
        method: 'CASH_ON_DELIVERY',
        direction: 'REFUND',
        status,
        amountPoysha: 5_000n,
        capturedAt: status === 'CAPTURED' ? ago(0) : null,
      })),
    });

    expect(await read()).toMatchObject({
      revenuePoysha: 23_000,
      costPoysha: 18_000,
      profitPoysha: 5_000,
    });
  });

  it('goes by the day of delivery, and leaves out what was refunded in full', async () => {
    const batch = await seedBatch(50, 9_000n);
    await seedDelivered([{ batch, quantity: 1 }], { placedAt: ago(12) });
    await seedDelivered([{ batch, quantity: 5 }], { deliveredAt: ago(9), placedAt: ago(9, 5) });
    await seedDelivered([{ batch, quantity: 5 }], { status: 'REFUNDED' });
    await seedDelivered([{ batch, quantity: 5 }], { paymentStatus: 'REFUNDED' });

    expect(await read('7d')).toMatchObject({ revenuePoysha: 15_000, costPoysha: 9_000 });
    expect(await read('30d')).toMatchObject({ revenuePoysha: 90_000, costPoysha: 54_000 });
  });

  it('ignores stock that left for another reason', async () => {
    const batch = await seedBatch(50, 9_000n);
    const order = await seedDelivered([{ batch, quantity: 1 }]);
    const movement = { warehouseId: hub.id, variantId: variant.id, batchId: batch.id, delta: -4 };
    await prisma.stockMovement.createMany({
      data: [
        { ...movement, reason: 'DAMAGE' },
        { ...movement, reason: 'RESERVED', referenceType: 'Order', referenceId: order.id },
        { ...movement, reason: 'SALE', referenceType: 'Transfer', referenceId: order.id },
      ],
    });

    expect(await read()).toMatchObject({ costPoysha: 9_000, coveragePercent: 100 });
  });

  it('gives no coverage, rather than 0, when nothing was delivered', async () => {
    expect(await read()).toEqual({
      revenuePoysha: 0,
      costPoysha: 0,
      profitPoysha: 0,
      coveragePercent: null,
    });
  });

  it('answers the owner only, signed in, for a range it knows', async () => {
    for (const role of Object.values(UserRole)) {
      const { status } = await get('profit', await signIn(role));
      expect([role, status]).toEqual([role, role === UserRole.SUPER_ADMIN ? 200 : 403]);
    }
    expect((await get('profit', {})).status).toBe(401);
    expect((await get('profit?range=365d', await signIn(UserRole.SUPER_ADMIN))).status).toBe(400);
  });
});
