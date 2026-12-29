import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  PrismaClient,
  ProductVariant,
  UserRole,
  Warehouse,
} from '../src/infra/prisma/prisma-client';
import { OrderDto } from '../src/modules/order/dto/order.dto';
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
import { ADDRESS_PHONE_LOCAL, clearStore, placeOrder, seedStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-expired-stock-suite-signing-secret-3232';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-expired-stock';
const PASSWORD = 'correct horse battery staple';
const HOUR_MS = 60 * 60_000;
const LOCK_POLL_MS = 20;
const LOCK_WAIT_MS = 5_000;

/**
 * Units past their expiry are never sold: not offered in the basket, not promised at checkout, not
 * sent out. Run through the real API, because the rule spans four modules and row locks.
 */
describe('Expired stock is not sold (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let variant: ProductVariant;
  let hub: Warehouse;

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
    ({ variant, hub } = await seedStore(prisma));
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
  });

  /** Puts batches on the shelf, plus `loose` units that belong to none. */
  const stock = async (
    batches: { units: number; expiresInHours: number | null }[],
    loose = 0,
  ): Promise<string[]> => {
    const onHand = batches.reduce((total, { units }) => total + units, loose);
    await prisma.inventory.updateMany({
      where: { variantId: variant.id },
      data: { quantityOnHand: onHand },
    });
    const ids: string[] = [];
    for (const { units, expiresInHours } of batches) {
      const batch = await prisma.inventoryBatch.create({
        data: {
          warehouseId: hub.id,
          variantId: variant.id,
          quantity: units,
          receivedAt: new Date(Date.now() - 240 * HOUR_MS),
          expiresAt:
            expiresInHours === null ? null : new Date(Date.now() + expiresInHours * HOUR_MS),
        },
      });
      ids.push(batch.id);
    }
    return ids;
  };

  const signIn = async (
    name: string,
    role: UserRole = UserRole.CUSTOMER,
  ): Promise<{ accessToken: string; deviceId: string }> => {
    const email = `${name}@barakahbazaar.com.bd`;
    await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const { accessToken } = await loginAs(app, email, PASSWORD, DEVICE);
    return { accessToken, deviceId: DEVICE };
  };

  const headersOf = (session: { accessToken: string; deviceId: string }): Record<string, string> =>
    authHeaders(session.accessToken, session.deviceId);

  const addToCart = (headers: Record<string, string>, quantity: number): request.Test =>
    request(app.getHttpServer())
      .post('/api/v1/cart/items')
      .set(headers)
      .send({ variantId: variant.id, quantity });

  const saveAddress = async (headers: Record<string, string>): Promise<string> => {
    const address = await request(app.getHttpServer())
      .post('/api/v1/users/me/addresses')
      .set(headers)
      .send({
        recipientName: 'Rahim Uddin',
        phone: ADDRESS_PHONE_LOCAL,
        division: 'Dhaka',
        district: 'Dhaka',
        unit: 'Savar',
        addressLine: 'House 12, Road 4',
      });
    expect(address.status).toBe(201);
    return address.body.id as string;
  };

  const checkOut = (headers: Record<string, string>, addressId: string): request.Test =>
    request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(headers)
      .send({ addressId, paymentMethod: 'CASH_ON_DELIVERY' });

  const shelf = async (): Promise<{ onHand: number; reserved: number }> => {
    const line = await prisma.inventory.findFirstOrThrow({ where: { variantId: variant.id } });
    return { onHand: line.quantityOnHand, reserved: line.quantityReserved };
  };

  const unitsIn = async (batchIds: string[]): Promise<number[]> => {
    const batches = await prisma.inventoryBatch.findMany({ where: { id: { in: batchIds } } });
    return batchIds.map((id) => batches.find((batch) => batch.id === id)?.quantity ?? -1);
  };

  describe('in the basket', () => {
    it('is out of stock when every batch has expired', async () => {
      await stock([{ units: 8, expiresInHours: -1 }]);

      const response = await addToCart(headersOf(await signIn('basket')), 1);

      expect([response.status, response.body.message]).toEqual([409, 'That item is out of stock.']);
    });

    it('offers what is in date, undated, or in no batch', async () => {
      await stock(
        [
          { units: 8, expiresInHours: -1 },
          { units: 2, expiresInHours: 1 },
          { units: 3, expiresInHours: null },
        ],
        4,
      );
      const headers = headersOf(await signIn('basket'));

      const tooMany = await addToCart(headers, 10);
      const all = await addToCart(headers, 9);

      expect([tooMany.status, tooMany.body.message]).toEqual([
        409,
        'Only 9 left in stock. Reduce the quantity or try again later.',
      ]);
      expect(all.status).toBe(200);
    });
  });

  describe('at checkout', () => {
    it('says the item ran out when it expired in the basket', async () => {
      const [batch] = await stock([{ units: 5, expiresInHours: 1 }]);
      const headers = headersOf(await signIn('late'));
      const addressId = await saveAddress(headers);
      expect((await addToCart(headers, 2)).status).toBe(200);
      await prisma.inventoryBatch.update({
        where: { id: batch },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const slots = await request(app.getHttpServer())
        .get('/api/v1/orders/delivery-slots')
        .query({ addressId })
        .set(headers);
      const placed = await checkOut(headers, addressId);

      for (const refused of [slots, placed]) {
        expect([refused.status, refused.body.message]).toEqual([
          409,
          'Only 0 of "bKash Product" left in stock. Adjust your basket and try again.',
        ]);
      }
      expect(await prisma.order.count()).toBe(0);
      expect(await shelf()).toEqual({ onHand: 5, reserved: 0 });
    });

    /** Connections waiting for a lock another transaction holds. */
    const waitForBlocked = async (count: number): Promise<void> => {
      const deadline = Date.now() + LOCK_WAIT_MS;
      while (Date.now() < deadline) {
        const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
          SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event IN ('transactionid', 'tuple')`;
        if (waiting >= count) {
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
      }
      throw new Error(`Never saw ${count} checkouts waiting for the stock row`);
    };

    it('gives the last in-date unit to one of two customers', async () => {
      // Five on the shelf, so the database's own check would let both through.
      await stock([
        { units: 4, expiresInHours: -1 },
        { units: 1, expiresInHours: 24 },
      ]);
      const customers = [headersOf(await signIn('first')), headersOf(await signIn('second'))];
      const checkouts: { headers: Record<string, string>; addressId: string }[] = [];
      for (const headers of customers) {
        checkouts.push({ headers, addressId: await saveAddress(headers) });
        expect((await addToCart(headers, 1)).status).toBe(200);
      }

      // Holding the row lets both pass the first look before either can write.
      const racing = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM inventory WHERE variant_id = ${variant.id}::uuid FOR UPDATE`;
        const sent = checkouts.map(({ headers, addressId }) =>
          checkOut(headers, addressId).then((response) => response),
        );
        await waitForBlocked(2);
        return { sent };
      });
      const responses = await Promise.all(racing.sent);

      expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);
      expect(responses.find(({ status }) => status === 409)?.body.message).toBe(
        'Only 0 of "bKash Product" left in stock. Adjust your basket and try again.',
      );
      expect(await prisma.order.count()).toBe(1);
      expect(await shelf()).toEqual({ onHand: 5, reserved: 1 });
    });
  });

  describe('at dispatch', () => {
    const picking = async (quantity: number): Promise<OrderDto> => {
      const order = await placeOrder(
        app,
        await signIn('buyer'),
        { variantId: variant.id, quantity },
        'CASH_ON_DELIVERY',
      );
      await prisma.order.update({ where: { id: order.id }, data: { status: 'PICKING' } });
      return order;
    };

    const dispatch = async (orderId: string): Promise<request.Response> =>
      request(app.getHttpServer())
        .patch(`/api/v1/admin/orders/${orderId}/status`)
        .set(headersOf(await signIn('ops', UserRole.OPS)))
        .send({ status: 'DISPATCHED' });

    it('leaves expired batches on the shelf and takes the next to expire', async () => {
      const batches = await stock([
        { units: 5, expiresInHours: -1 },
        { units: 2, expiresInHours: 24 },
        { units: 5, expiresInHours: 48 },
      ]);
      const order = await picking(3);

      const response = await dispatch(order.id);

      expect([response.status, response.body.status]).toEqual([200, 'DISPATCHED']);
      expect(await unitsIn(batches)).toEqual([5, 0, 4]);
      expect(await shelf()).toEqual({ onHand: 9, reserved: 0 });
    });

    it('refuses, changing nothing, when the stock expired after the order was placed', async () => {
      const batches = await stock([
        { units: 1, expiresInHours: 24 },
        { units: 4, expiresInHours: 1 },
      ]);
      const order = await picking(3);
      await prisma.inventoryBatch.update({
        where: { id: batches[1] },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const response = await dispatch(order.id);

      expect([response.status, response.body.message]).toEqual([
        409,
        'Only 1 of "bKash Product" at this hub are in date, too few for this order. Receive fresh stock, or cancel the order.',
      ]);
      const after = await prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { events: true },
      });
      expect(after.status).toBe('PICKING');
      expect(after.events.map((event) => event.toStatus)).toEqual(['PLACED']);
      expect(await unitsIn(batches)).toEqual([1, 4]);
      expect(await shelf()).toEqual({ onHand: 5, reserved: 3 });
      expect(await prisma.stockMovement.count({ where: { reason: 'SALE' } })).toBe(0);
    });

    it('ships units that are in no batch', async () => {
      const batches = await stock([{ units: 5, expiresInHours: -1 }], 3);
      const order = await picking(3);

      const response = await dispatch(order.id);

      expect(response.status).toBe(200);
      expect(await unitsIn(batches)).toEqual([5]);
      expect(await shelf()).toEqual({ onHand: 5, reserved: 0 });
    });
  });

  describe('for warehouse staff', () => {
    it('is counted apart, and a write-off takes it first', async () => {
      const batches = await stock([
        { units: 5, expiresInHours: 24 },
        { units: 4, expiresInHours: -1 },
      ]);
      const headers = headersOf(await signIn('keeper', UserRole.WAREHOUSE));
      const server = app.getHttpServer();

      const before = await request(server).get('/api/v1/admin/inventory').set(headers);
      const written = await request(server)
        .post('/api/v1/admin/inventory/adjustments')
        .set(headers)
        .send({
          warehouseId: hub.id,
          variantId: variant.id,
          delta: -4,
          reason: 'EXPIRY',
          note: 'Past its date',
        });

      expect(before.status).toBe(200);
      expect(before.body.items[0]).toMatchObject({
        quantityOnHand: 9,
        quantityExpired: 4,
        quantityAvailable: 5,
      });
      expect(written.status).toBeLessThan(300);
      expect(written.body).toMatchObject({
        quantityOnHand: 5,
        quantityExpired: 0,
        quantityAvailable: 5,
      });
      expect(await unitsIn(batches)).toEqual([5, 0]);
    });
  });
});
