import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { dhakaMinuteOfDay, dhakaToday } from '../src/common/time/dhaka-clock';
import {
  NotificationStatus,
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
import { clearStore, seedStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-dashboard-today-suite-signing-secret-32';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-dashboard-today';
const PASSWORD = 'correct horse battery staple';
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const minutesAgo = (minutes: number): Date => new Date(Date.now() - minutes * MINUTE_MS);
/** A Dhaka calendar day, counted from today, as `orders.delivery_date` holds it. */
const day = (offset: number): Date => new Date(dhakaToday(new Date()).getTime() + offset * DAY_MS);

/**
 * The dashboard's "today" sections over HTTP and a real database: which orders are due and in what
 * order, each threshold on both sides, and which role may read what.
 */
describe('Dashboard today sections (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let variant: ProductVariant;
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
    ({ variant, hub } = await seedStore(prisma));
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    ({ id: customerId } = await seedVerifiedUser(prisma, {
      email: 'today-buyer@barakahbazaar.com.bd',
      password: PASSWORD,
    }));
  });

  const signIn = async (role: UserRole): Promise<Record<string, string>> => {
    const email = `today-${role.toLowerCase().replace('_', '-')}@barakahbazaar.com.bd`;
    await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
  };

  const get = (section: string, headers: Record<string, string>): request.Test =>
    request(app.getHttpServer()).get(`/api/v1/admin/dashboard/${section}`).set(headers);

  const seedOrder = async (
    overrides: Partial<Prisma.OrderUncheckedCreateInput> = {},
  ): Promise<Order> => {
    orderCount += 1;
    return await prisma.order.create({
      data: {
        orderNumber: `BB-TODAY-${orderCount}`,
        userId: customerId,
        warehouseId: hub.id,
        paymentMethod: 'CASH_ON_DELIVERY',
        recipientName: 'Rahim Uddin',
        phone: '+8801712345678',
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 12, Road 4',
        subtotalPoysha: 30_000n,
        totalPoysha: 30_000n,
        items: {
          create: [2, 1].map((quantity) => ({
            variantId: variant.id,
            sku: 'E2E-BKS-1',
            productNameEn: 'Doi',
            productNameBn: 'দই',
            variantNameEn: '1 kg',
            quantity,
            unitPricePoysha: 10_000n,
            lineTotalPoysha: 10_000n * BigInt(quantity),
          })),
        },
        ...overrides,
      },
    });
  };

  const seedSlot = async (overrides: Partial<Prisma.DeliverySlotUncheckedCreateInput> = {}) =>
    await prisma.deliverySlot.create({
      data: {
        warehouseId: hub.id,
        labelEn: 'Morning',
        startMinute: 600,
        endMinute: 720,
        daysOfWeek: EVERY_DAY,
        capacity: 20,
        cutoffMinutes: 60,
        ...overrides,
      },
    });

  const seedClosedHub = async (): Promise<Warehouse> =>
    await prisma.warehouse.create({
      data: {
        code: 'DHK-OFF',
        nameEn: 'Closed Hub',
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 2, Road 2',
        isActive: false,
      },
    });

  describe('on an empty database', () => {
    it('gives zeros and empty lists everywhere', async () => {
      await prisma.inventory.deleteMany();
      const admin = await signIn(UserRole.SUPER_ADMIN);

      const [today, problems, stock, reviews] = await Promise.all(
        ['today', 'problems', 'stock', 'reviews'].map((section) => get(section, admin)),
      );

      expect(today.status).toBe(200);
      expect(today.body).toMatchObject({ slots: [], queue: { total: 0, items: [] } });
      expect(problems.body).toEqual({
        unconfirmed: 0,
        pickingTooLong: 0,
        dispatchedTooLong: 0,
        failedMessages: 0,
        unpaidOnline: 0,
        heldPayments: 0,
        stuckRefunds: 0,
      });
      const none = { total: 0, items: [] };
      expect(stock.body).toEqual({ outOfStock: none, low: none, expiring: none });
      expect(reviews.body).toEqual({ waiting: 0, oldestCreatedAt: null });
    });
  });

  describe('GET /admin/dashboard/today', () => {
    it('ranks overdue first, then today by slot, then orders with no slot', async () => {
      const evening = await seedSlot({ labelEn: 'Evening', startMinute: 1080, endMinute: 1200 });
      const morning = await seedSlot();
      const names = new Map<string, string>();
      const seed = async (
        name: string,
        data: Partial<Prisma.OrderUncheckedCreateInput>,
      ): Promise<void> => {
        names.set((await seedOrder(data)).id, name);
      };
      const slot = (id: string, offset: number) => ({
        deliverySlotId: id,
        deliveryDate: day(offset),
      });
      // Seeded out of order, so that neither insertion nor placement order can pass by luck.
      await seed('no slot', { placedAt: minutesAgo(5000) });
      await seed('evening', { ...slot(evening.id, 0), placedAt: minutesAgo(3000) });
      await seed('morning, later', { ...slot(morning.id, 0), placedAt: minutesAgo(10) });
      await seed('morning, picking', {
        ...slot(morning.id, 0),
        placedAt: minutesAgo(20),
        status: 'PICKING',
      });
      await seed('yesterday', { ...slot(evening.id, -1), status: 'CONFIRMED' });
      await seed('two days late', slot(evening.id, -2));
      await seed('tomorrow', slot(morning.id, 1));
      await seed('sent', { ...slot(morning.id, 0), status: 'DISPATCHED' });
      await seed('cancelled', { ...slot(morning.id, 0), status: 'CANCELLED' });
      await seed('bKash unpaid', { ...slot(morning.id, 0), paymentMethod: 'BKASH' });
      await seed('SSLCommerz unpaid', { ...slot(morning.id, 0), paymentMethod: 'SSLCOMMERZ' });
      await seed('payment to check', {
        ...slot(morning.id, 0),
        status: 'CONFIRMED',
        paymentMethod: 'SSLCOMMERZ',
        paymentStatus: 'PAID',
        paymentHeldAt: minutesAgo(1),
      });
      await seed('bKash paid', {
        ...slot(evening.id, 0),
        paymentMethod: 'BKASH',
        paymentStatus: 'PAID',
        placedAt: minutesAgo(30),
      });

      const response = await get('today', await signIn(UserRole.OPS));

      expect(response.status).toBe(200);
      const { queue, slots } = response.body as {
        queue: { total: number; items: { orderId: string; overdue: boolean }[] };
        slots: Record<string, unknown>[];
      };
      expect(queue.items.map((item) => names.get(item.orderId))).toEqual([
        'two days late',
        'yesterday',
        'morning, picking',
        'morning, later',
        'evening',
        'bKash paid',
        'no slot',
      ]);
      expect(queue.total).toBe(7);
      expect(queue.items.map((item) => item.overdue)).toEqual([
        true,
        true,
        false,
        false,
        false,
        false,
        false,
      ]);
      // Morning holds the two open orders, the sent one, the two unpaid ones and the one
      // whose payment is to be checked. Only two are to send.
      expect(slots).toEqual([
        expect.objectContaining({ id: morning.id, booked: 6, open: 2, capacity: 20 }),
        expect.objectContaining({ id: evening.id, booked: 2, open: 2 }),
      ]);
    });

    it('lists the queue when no slot runs today, and carries nothing personal', async () => {
      const weekday = dhakaToday(new Date()).getUTCDay();
      const slot = await seedSlot({ daysOfWeek: [(weekday + 1) % 7] });
      await seedSlot({ labelEn: 'Switched off', isActive: false });
      await seedSlot({ labelEn: 'Closed hub', warehouseId: (await seedClosedHub()).id });
      const placedAt = minutesAgo(42);
      const order = await seedOrder({
        deliverySlotId: slot.id,
        deliveryDate: day(-1),
        placedAt,
        customerNote: 'Call Rahim Uddin',
      });

      const response = await get('today', await signIn(UserRole.WAREHOUSE));

      expect(response.body.slots).toEqual([]);
      expect(response.body.queue).toEqual({
        total: 1,
        items: [
          {
            orderId: order.id,
            orderNumber: order.orderNumber,
            status: 'PLACED',
            itemCount: 3,
            area: 'Savar',
            slotLabel: 'Morning',
            overdue: true,
            placedAt: placedAt.toISOString(),
          },
        ],
      });
      expect(JSON.stringify(response.body)).not.toMatch(/Rahim|1712345678|House 12/);
    });

    it('lists twenty and counts them all', async () => {
      for (let index = 0; index < 21; index += 1) {
        await seedOrder();
      }

      const response = await get('today', await signIn(UserRole.OPS));

      expect(response.body.queue.total).toBe(21);
      expect(response.body.queue.items).toHaveLength(20);
    });

    it('flags a slot that has started with an order still in the hub', async () => {
      const slot = await seedSlot({ startMinute: 0, endMinute: 1440, cutoffMinutes: 0 });
      await seedOrder({ deliverySlotId: slot.id, deliveryDate: day(0) });
      const before = dhakaMinuteOfDay(new Date());

      const response = await get('today', await signIn(UserRole.OPS));

      const [shown] = response.body.slots as { atRisk: boolean; minutesToCutoff: number }[];
      expect(shown.atRisk).toBe(true);
      expect(shown.minutesToCutoff).toBeLessThanOrEqual(-before);
    });
  });

  describe('GET /admin/dashboard/problems', () => {
    /** An order that entered `status` this many minutes ago, having been placed long before. */
    const inStatusFor = async (status: 'PICKING' | 'DISPATCHED', minutes: number) => {
      const order = await seedOrder({ status, placedAt: minutesAgo(10_000) });
      await prisma.orderEvent.create({
        data: { orderId: order.id, toStatus: status, createdAt: minutesAgo(minutes) },
      });
      // Paid online a moment ago, which does not make it newly packed.
      await prisma.orderEvent.create({
        data: { orderId: order.id, fromStatus: status, toStatus: status, createdAt: minutesAgo(1) },
      });
    };

    const seedMessage = async (status: NotificationStatus, minutes: number) =>
      await prisma.notification.create({
        data: {
          channel: 'SMS',
          templateId: 'order-placed',
          language: 'EN',
          recipient: '+8801712345678',
          status,
          createdAt: minutesAgo(minutes),
        },
      });

    it('counts each problem just past its threshold and not just before it', async () => {
      const bkash = { paymentMethod: 'BKASH' } as const;
      await seedOrder({ placedAt: minutesAgo(29) });
      await seedOrder({ placedAt: minutesAgo(31) });
      await inStatusFor('PICKING', 119);
      await inStatusFor('PICKING', 121);
      await inStatusFor('DISPATCHED', 359);
      await inStatusFor('DISPATCHED', 361);
      await seedOrder({ ...bkash, placedAt: minutesAgo(14) });
      await seedOrder({ ...bkash, placedAt: minutesAgo(16) });
      await seedOrder({ paymentMethod: 'SSLCOMMERZ', placedAt: minutesAgo(16) });
      // Never paid and since cancelled: nothing left to chase.
      await seedOrder({ ...bkash, placedAt: minutesAgo(500), status: 'CANCELLED' });
      await seedMessage('FAILED', 24 * 60 - 1);
      await seedMessage('ABANDONED', 60);
      await seedMessage('FAILED', 24 * 60 + 1);
      await seedMessage('SENT', 60);
      const held = { paymentStatus: 'PAID', paymentHeldAt: minutesAgo(1) } as const;
      await seedOrder({ ...bkash, ...held, status: 'CONFIRMED' });
      await seedOrder({ ...bkash, ...held, status: 'PICKING' });
      // Cancelled instead of approved: nobody has to look at it any more.
      await seedOrder({ ...bkash, ...held, status: 'CANCELLED' });
      const refunded = await seedOrder({ ...bkash, status: 'CANCELLED', paymentStatus: 'PAID' });
      await prisma.paymentTransaction.createMany({
        data: [1, 3].map((minutes) => ({
          orderId: refunded.id,
          method: 'BKASH',
          direction: 'REFUND',
          status: 'PENDING',
          amountPoysha: 100n,
          gatewayReference: `refund:TRX${minutes}`,
          createdAt: minutesAgo(minutes),
        })),
      });

      const [ops, support] = await Promise.all([
        get('problems', await signIn(UserRole.OPS)),
        get('problems', await signIn(UserRole.SUPPORT)),
      ]);

      const shared = {
        unconfirmed: 1,
        pickingTooLong: 1,
        dispatchedTooLong: 1,
        failedMessages: 2,
      };
      expect(ops.body).toEqual({ ...shared, unpaidOnline: 2, heldPayments: 2, stuckRefunds: 1 });
      expect(support.body).toEqual(shared);
    });
  });

  describe('GET /admin/dashboard/stock', () => {
    interface Shelf {
      name: string;
      onHand?: number;
      reserved?: number;
      reorderLevel?: number;
      published?: boolean;
      productActive?: boolean;
      variantActive?: boolean;
      warehouseId?: string;
    }

    const seedShelf = async (shelf: Shelf): Promise<string> => {
      const { name, onHand = 100, reserved = 0, reorderLevel, published = true } = shelf;
      const { productActive, variantActive, warehouseId = hub.id } = shelf;
      const slug = `today-${name.toLowerCase().replace(/\W+/g, '-')}`;
      const { categoryId } = await prisma.product.findUniqueOrThrow({
        where: { id: variant.productId },
      });
      const product = await prisma.product.create({
        data: {
          slug,
          nameEn: name,
          nameBn: name,
          categoryId,
          publishedAt: published ? minutesAgo(60) : null,
          isActive: productActive,
          variants: {
            create: {
              isActive: variantActive,
              sku: slug,
              nameEn: '500g',
              nameBn: '৫০০ গ্রাম',
              pricePoysha: 100n,
              unitLabel: '500g',
            },
          },
        },
        include: { variants: true },
      });
      await prisma.inventory.create({
        data: {
          warehouseId,
          variantId: product.variants[0].id,
          quantityOnHand: onHand,
          quantityReserved: reserved,
          reorderLevel,
        },
      });
      return product.variants[0].id;
    };

    it('separates out of stock from low, using five where no level is set', async () => {
      await seedShelf({ name: 'Sold out', onHand: 0 });
      await seedShelf({ name: 'All reserved', onHand: 4, reserved: 4 });
      await seedShelf({ name: 'Draft', onHand: 0, published: false });
      await seedShelf({ name: 'Five left', onHand: 7, reserved: 2 });
      await seedShelf({ name: 'Six left', onHand: 6 });
      await seedShelf({ name: 'Own level', onHand: 30, reorderLevel: 30 });
      await seedShelf({ name: 'Above own level', onHand: 3, reorderLevel: 2 });

      const response = await get('stock', await signIn(UserRole.WAREHOUSE));

      expect(response.status).toBe(200);
      const { outOfStock, low } = response.body as Record<
        'outOfStock' | 'low',
        { total: number; items: { name: string; available: number }[] }
      >;
      expect(outOfStock.total).toBe(2);
      expect(outOfStock.items).toEqual([
        expect.objectContaining({ name: 'All reserved', available: 0 }),
        {
          productId: expect.any(String),
          name: 'Sold out',
          variant: '500g',
          warehouse: 'bKash Hub',
          available: 0,
        },
      ]);
      expect(low.total).toBe(2);
      expect(low.items.map((item) => [item.name, item.available])).toEqual([
        ['Five left', 5],
        ['Own level', 30],
      ]);
    });

    it('counts expired units as gone, as the shop does', async () => {
      const expire = async (variantId: string, quantity: number): Promise<void> => {
        await prisma.inventoryBatch.create({
          data: {
            warehouseId: hub.id,
            variantId,
            quantity,
            receivedAt: minutesAgo(60 * 24 * 30),
            expiresAt: minutesAgo(1),
          },
        });
      };
      await expire(await seedShelf({ name: 'All expired', onHand: 40 }), 40);
      const mostly = await seedShelf({ name: 'Mostly expired', onHand: 40, reserved: 2 });
      await expire(mostly, 20);
      await expire(mostly, 15);

      const response = await get('stock', await signIn(UserRole.WAREHOUSE));

      const { outOfStock, low } = response.body as Record<
        'outOfStock' | 'low',
        { items: { name: string; available: number }[] }
      >;
      expect(outOfStock.items.map((item) => [item.name, item.available])).toEqual([
        ['All expired', 0],
      ]);
      expect(low.items.map((item) => [item.name, item.available])).toEqual([['Mostly expired', 3]]);
    });

    it('leaves out what is no longer sold and hubs that are closed', async () => {
      const closed = await seedClosedHub();
      await seedShelf({ name: 'Withdrawn', onHand: 0, productActive: false });
      await seedShelf({ name: 'Size dropped', onHand: 0, variantActive: false });
      await seedShelf({ name: 'Closed hub', onHand: 0, warehouseId: closed.id });
      await prisma.inventoryBatch.create({
        data: {
          warehouseId: closed.id,
          variantId: variant.id,
          quantity: 4,
          receivedAt: minutesAgo(60),
          expiresAt: minutesAgo(-60),
        },
      });

      const response = await get('stock', await signIn(UserRole.WAREHOUSE));

      const none = { total: 0, items: [] };
      expect(response.body).toEqual({ outOfStock: none, low: none, expiring: none });
    });

    it('lists ten of each and counts them all', async () => {
      for (let index = 0; index < 11; index += 1) {
        await seedShelf({ name: `Out ${index}`, onHand: 0 });
        await prisma.inventoryBatch.create({
          data: {
            warehouseId: hub.id,
            variantId: await seedShelf({ name: `Low ${index}`, onHand: 1 }),
            quantity: 1,
            receivedAt: minutesAgo(60),
            expiresAt: minutesAgo(-60),
          },
        });
      }

      const response = await get('stock', await signIn(UserRole.WAREHOUSE));

      for (const list of ['outOfStock', 'low', 'expiring']) {
        const { total, items } = response.body[list] as { total: number; items: unknown[] };
        expect([list, total, items.length]).toEqual([list, 11, 10]);
      }
    });

    it('lists batches expiring within seven days, expired ones first, empty ones never', async () => {
      const batch = async (name: string, minutes: number, quantity = 4): Promise<void> => {
        await prisma.inventoryBatch.create({
          data: {
            warehouseId: hub.id,
            variantId: await seedShelf({ name }),
            quantity,
            receivedAt: minutesAgo(60 * 24 * 30),
            expiresAt: minutesAgo(-minutes),
          },
        });
      };
      const days = (count: number): number => count * 24 * 60;
      await batch('In six days', days(6));
      await batch('In two days', days(2));
      await batch('Expired', -60);
      await batch('In eight days', days(8));
      await batch('Gone', days(1), 0);

      const response = await get('stock', await signIn(UserRole.SUPER_ADMIN));

      const { expiring } = response.body as {
        expiring: { total: number; items: { name: string; urgent: boolean; quantity: number }[] };
      };
      expect(expiring.total).toBe(3);
      expect(expiring.items.map((item) => [item.name, item.urgent, item.quantity])).toEqual([
        ['Expired', true, 4],
        ['In two days', true, 4],
        ['In six days', false, 4],
      ]);
    });
  });

  describe('GET /admin/dashboard/reviews', () => {
    it('counts only the ones still waiting', async () => {
      const oldest = minutesAgo(3000);
      const seedReview = async (data: Partial<Prisma.ReviewUncheckedCreateInput>) => {
        const order = await seedOrder({ status: 'DELIVERED' });
        const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
        await prisma.review.create({
          data: {
            productId: variant.productId,
            orderItemId: item.id,
            userId: customerId,
            rating: 4,
            ...data,
          },
        });
      };
      await seedReview({ createdAt: minutesAgo(10) });
      await seedReview({ createdAt: oldest });
      await seedReview({
        createdAt: minutesAgo(9000),
        status: 'PUBLISHED',
        moderatedBy: customerId,
        moderatedAt: new Date(),
      });

      const response = await get('reviews', await signIn(UserRole.MARKETING));

      expect(response.body).toEqual({ waiting: 2, oldestCreatedAt: oldest.toISOString() });
    });
  });

  describe('who may read what', () => {
    it.each([
      ['CUSTOMER', []],
      ['OPS', ['today', 'problems']],
      ['WAREHOUSE', ['today', 'stock']],
      ['MARKETING', ['reviews']],
      ['SUPPORT', ['problems']],
    ] as const)('%s reads only %j', async (role, allowed) => {
      const headers = await signIn(role);

      for (const section of ['today', 'problems', 'stock', 'reviews']) {
        const { status } = await get(section, headers);
        expect([section, status]).toEqual([
          section,
          (allowed as readonly string[]).includes(section) ? 200 : 403,
        ]);
      }
    });

    it('turns away a caller who is not signed in', async () => {
      for (const section of ['today', 'problems', 'stock', 'reviews']) {
        expect((await get(section, {})).status).toBe(401);
      }
    });
  });
});
