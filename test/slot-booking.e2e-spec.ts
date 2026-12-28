import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { dhakaDate } from '../src/common/time/dhaka-clock';
import { PrismaClient, ProductVariant, Warehouse } from '../src/infra/prisma/prisma-client';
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
import { ADDRESS_PHONE_LOCAL, clearStore, seedStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-slot-booking-suite-signing-secret-3232';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-slot-booking';
const PASSWORD = 'correct horse battery staple';
const CUSTOMER = 'slot-customer@barakahbazaar.com.bd';
const DAY_MS = 24 * 60 * 60_000;

/**
 * Booking a delivery window through the real API and a real DATE column: the day the customer was
 * offered is the day stored and the day counted against the window's capacity, whatever zone the
 * server runs in.
 */
describe('Booking a delivery slot (end to end)', () => {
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

  it('stores the offered day and takes its last place', async () => {
    await prisma.deliverySlot.create({
      data: {
        warehouseId: hub.id,
        labelEn: 'Morning',
        startMinute: 600,
        endMinute: 720,
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        capacity: 1,
      },
    });
    await seedVerifiedUser(prisma, { email: CUSTOMER, password: PASSWORD });
    const headers = authHeaders(
      (await loginAs(app, CUSTOMER, PASSWORD, DEVICE)).accessToken,
      DEVICE,
    );
    const server = app.getHttpServer();
    const address = await request(server).post('/api/v1/users/me/addresses').set(headers).send({
      recipientName: 'Rahim Uddin',
      phone: ADDRESS_PHONE_LOCAL,
      division: 'Dhaka',
      district: 'Dhaka',
      unit: 'Savar',
      addressLine: 'House 12, Road 4',
    });
    expect(address.status).toBe(201);
    const addToCart = async (): Promise<void> => {
      const cart = await request(server)
        .post('/api/v1/cart/items')
        .set(headers)
        .send({ variantId: variant.id, quantity: 1 });
      expect(cart.status).toBe(200);
    };
    const offered = async (): Promise<{ slotId: string; date: string }[]> => {
      const slots = await request(server)
        .get('/api/v1/orders/delivery-slots')
        .query({ addressId: address.body.id })
        .set(headers);
      expect(slots.status).toBe(200);
      return slots.body as { slotId: string; date: string }[];
    };
    const place = (slotId: string, deliveryDate: string): request.Test =>
      request(server).post('/api/v1/orders').set(headers).send({
        addressId: address.body.id,
        paymentMethod: 'CASH_ON_DELIVERY',
        deliverySlotId: slotId,
        deliveryDate,
      });

    await addToCart();
    const tomorrow = dhakaDate(new Date(Date.now() + DAY_MS));
    const slot = (await offered()).find((one) => one.date === tomorrow);
    if (!slot) {
      throw new Error(`No slot was offered for ${tomorrow}`);
    }
    const placed = await place(slot.slotId, slot.date);
    expect(placed.status).toBe(201);

    const [stored] = await prisma.$queryRaw<{ day: string }[]>`
      SELECT delivery_date::text AS day FROM orders WHERE id = ${placed.body.id}::uuid`;
    expect(stored.day).toBe(tomorrow);

    await addToCart();
    expect((await offered()).map((one) => one.date)).not.toContain(tomorrow);
    const second = await place(slot.slotId, tomorrow);
    expect(second.status).toBe(409);
    expect(second.body.message).toBe(
      'That delivery slot is no longer available. Please choose another.',
    );
  });
});
