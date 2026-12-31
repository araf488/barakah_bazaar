import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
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
process.env.JWT_SECRET = 'e2e-dashboard-business-suite-signing-secret';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-dashboard-business';
const PASSWORD = 'correct horse battery staple';
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const ago = (days: number, hours = 0): Date =>
  new Date(Date.now() - days * DAY_MS - hours * HOUR_MS);

/**
 * The catalog, promotion and customer sections of the dashboard over HTTP and a real database:
 * what each one counts, what it leaves out, and who may read it.
 */
describe('Dashboard products, promotions and customers (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let hub: Warehouse;
  let variant: ProductVariant;
  let customerId: string;
  let orderCount = 0;

  /** Codes outlive the orders that used them, so neither shared clean-up removes them. */
  const clearPromotions = async (): Promise<void> => {
    await prisma.promotion.deleteMany();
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
        await clearPromotions();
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
    await clearPromotions();
    ({ hub, variant } = await seedStore(prisma));
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    ({ id: customerId } = await seedVerifiedUser(prisma, {
      email: 'business-buyer@barakahbazaar.com.bd',
      password: PASSWORD,
    }));
  });

  const signIn = async (role: UserRole): Promise<Record<string, string>> => {
    const email = `business-${role.toLowerCase().replace('_', '-')}@barakahbazaar.com.bd`;
    await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
  };

  const get = (section: string, headers: Record<string, string>): request.Test =>
    request(app.getHttpServer()).get(`/api/v1/admin/dashboard/${section}`).set(headers);

  const read = async <T>(section: string, role: UserRole = UserRole.MARKETING): Promise<T> => {
    const response = await get(section, await signIn(role));
    expect(response.status).toBe(200);
    return response.body as T;
  };

  const seedCustomer = async (email: string): Promise<string> =>
    (await seedVerifiedUser(prisma, { email, password: PASSWORD })).id;

  /** One order for `quantity` of one variant, at its price. */
  const seedOrder = async (
    overrides: Partial<Prisma.OrderUncheckedCreateInput> = {},
    { of = variant, quantity = 1 }: { of?: ProductVariant; quantity?: number } = {},
  ): Promise<Order> => {
    orderCount += 1;
    const lineTotalPoysha = of.pricePoysha * BigInt(quantity);
    return await prisma.order.create({
      data: {
        orderNumber: `BB-BUSINESS-${orderCount}`,
        userId: customerId,
        warehouseId: hub.id,
        paymentMethod: 'CASH_ON_DELIVERY',
        recipientName: 'Rahim Uddin',
        phone: '+8801712345678',
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 12, Road 4',
        subtotalPoysha: lineTotalPoysha,
        totalPoysha: lineTotalPoysha,
        placedAt: ago(0),
        items: {
          create: [
            {
              variantId: of.id,
              sku: of.sku,
              productNameEn: 'As it was called then',
              productNameBn: 'x',
              variantNameEn: of.nameEn,
              quantity,
              unitPricePoysha: of.pricePoysha,
              lineTotalPoysha,
            },
          ],
        },
        ...overrides,
      },
    });
  };

  /** Another product on sale, in its own category, with `stock` on the shelf. */
  const seedProduct = async (
    name: string,
    {
      stock = 10,
      reserved = 0,
      ...overrides
    }: { stock?: number; reserved?: number } & Partial<Prisma.ProductUncheckedCreateInput> = {},
  ): Promise<ProductVariant> => {
    const slug = name.toLowerCase().replaceAll(' ', '-');
    const category = await prisma.category.create({
      data: { slug: `c-${slug}`, nameEn: `${name} category`, nameBn: 'x' },
    });
    const product = await prisma.product.create({
      data: {
        slug,
        nameEn: name,
        nameBn: 'x',
        categoryId: category.id,
        publishedAt: ago(60),
        ...overrides,
      },
    });
    const created = await prisma.productVariant.create({
      data: {
        productId: product.id,
        sku: `SKU-${slug}`,
        nameEn: '500 g',
        nameBn: 'x',
        pricePoysha: 10_000n,
        unitLabel: '500g',
      },
    });
    await prisma.inventory.create({
      data: {
        warehouseId: hub.id,
        variantId: created.id,
        quantityOnHand: stock,
        quantityReserved: reserved,
      },
    });
    return created;
  };

  describe('GET /admin/dashboard/catalog', () => {
    interface CatalogBody {
      topProducts: {
        productId: string;
        name: string;
        units: { current: number; previous: number; changePercent: number | null };
        salesPoysha: { current: number; previous: number };
      }[];
      categories: { name: string; salesPoysha: number }[];
      notSelling: { total: number; items: { name: string; available: number }[] };
      ratings: { average: number | null; count: number; low: { rating: number; title: string }[] };
    }

    it('ranks products and categories by sales, each beside the period before', async () => {
      const honey = await seedProduct('Honey');
      await seedOrder({}, { quantity: 2 });
      await seedOrder({}, { of: honey, quantity: 4 });
      await seedOrder({ placedAt: ago(7, 1) }, { of: honey, quantity: 2 });
      // Neither a sale nor in either stretch.
      await seedOrder({ status: 'CANCELLED' }, { quantity: 50 });
      await seedOrder({ paymentMethod: 'BKASH' }, { quantity: 50 });
      await seedOrder({ placedAt: ago(20) }, { quantity: 50 });

      const body = await read<CatalogBody>('catalog?range=7d');

      expect(body.topProducts).toEqual([
        {
          productId: honey.productId,
          name: 'Honey',
          units: { current: 4, previous: 2, changePercent: 100 },
          salesPoysha: { current: 40_000, previous: 20_000, changePercent: 100 },
        },
        {
          productId: variant.productId,
          name: 'bKash Product',
          units: { current: 2, previous: 0, changePercent: null },
          salesPoysha: { current: 30_000, previous: 0, changePercent: null },
        },
      ]);
      expect(body.categories.map(({ name, salesPoysha }) => [name, salesPoysha])).toEqual([
        ['Honey category', 40_000],
        ['bKash', 30_000],
      ]);
    });

    it('leaves out a product that sold only in the period before', async () => {
      const ghee = await seedProduct('Ghee');
      await seedOrder({ placedAt: ago(7, 1) }, { of: ghee, quantity: 9 });
      await seedOrder();

      const { topProducts } = await read<CatalogBody>('catalog?range=7d');

      expect(topProducts.map(({ name }) => name)).toEqual(['bKash Product']);
    });

    it('lists no more than its limits, and counts everything that is not selling', async () => {
      for (let index = 0; index < 11; index += 1) {
        await seedOrder({}, { of: await seedProduct(`Sells ${index}`) });
        await seedProduct(`Waits ${index}`);
      }

      const body = await read<CatalogBody>('catalog');

      expect(body.topProducts).toHaveLength(10);
      expect(body.categories).toHaveLength(8);
      expect(body.notSelling.items).toHaveLength(10);
      // The eleven, and the product every test starts with.
      expect(body.notSelling.total).toBe(12);
    });

    it('lists what is on sale and in stock but has not sold in 30 days', async () => {
      const soldLongAgo = await seedProduct('Sold long ago', { stock: 7 });
      await seedOrder({ placedAt: ago(40) }, { of: soldLongAgo });
      const cancelledOnly = await seedProduct('Cancelled only', { stock: 9 });
      await seedOrder({ status: 'CANCELLED' }, { of: cancelledOnly });
      const soldLately = await seedProduct('Sold lately');
      await seedOrder({ placedAt: ago(20) }, { of: soldLately });
      await seedProduct('All reserved', { stock: 5, reserved: 5 });
      const partlyExpired = await seedProduct('Partly expired', { stock: 6 });
      const allExpired = await seedProduct('All expired', { stock: 5 });
      await prisma.inventoryBatch.createMany({
        data: [partlyExpired, allExpired].map(({ id }) => ({
          warehouseId: hub.id,
          variantId: id,
          quantity: 5,
          receivedAt: ago(60),
          expiresAt: ago(1),
        })),
      });
      await seedProduct('Draft', { publishedAt: null });
      await seedProduct('Withdrawn', { isActive: false });
      const { id: dropped } = await seedProduct('Size dropped');
      await prisma.productVariant.update({ where: { id: dropped }, data: { isActive: false } });
      const { id: elsewhere } = await seedProduct('Closed hub');
      const closed = await prisma.warehouse.create({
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
      await prisma.inventory.updateMany({
        where: { variantId: elsewhere },
        data: { warehouseId: closed.id },
      });
      await seedOrder();

      const { notSelling } = await read<CatalogBody>('catalog?range=today');

      expect(notSelling.total).toBe(3);
      expect(notSelling.items).toEqual([
        { productId: cancelledOnly.productId, name: 'Cancelled only', available: 9 },
        { productId: soldLongAgo.productId, name: 'Sold long ago', available: 7 },
        { productId: partlyExpired.productId, name: 'Partly expired', available: 1 },
      ]);
    });

    it('averages published ratings only, and lists the low ones', async () => {
      const review = async (
        rating: number,
        title: string,
        overrides: Partial<Prisma.ReviewUncheckedCreateInput> = {},
      ): Promise<void> => {
        const order = await seedOrder({ status: 'DELIVERED' });
        const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
        await prisma.review.create({
          data: {
            productId: variant.productId,
            orderItemId: item.id,
            userId: customerId,
            rating,
            title,
            status: 'PUBLISHED',
            moderatedBy: customerId,
            moderatedAt: new Date(),
            createdAt: ago(1),
            ...overrides,
          },
        });
      };
      await review(5, 'Good');
      await review(2, 'Leaked', { createdAt: ago(2) });
      await review(1, 'Stale');
      await review(1, 'Waiting', {
        status: 'PENDING',
        moderatedBy: null,
        moderatedAt: null,
      });
      await review(1, 'Old', { createdAt: ago(9) });

      const { ratings } = await read<CatalogBody>('catalog?range=7d');

      expect(ratings).toMatchObject({ average: 2.7, count: 3 });
      expect(ratings.low.map(({ rating, title }) => [rating, title])).toEqual([
        [1, 'Stale'],
        [2, 'Leaked'],
      ]);
    });
  });

  describe('GET /admin/dashboard/promotions', () => {
    interface PromotionsBody {
      running: number;
      endingSoon: number;
      top: { code: string; redemptions: number; discountPoysha: number; salesPoysha: number }[];
    }

    const seedPromotion = async (
      code: string,
      overrides: Partial<Prisma.PromotionUncheckedCreateInput> = {},
    ): Promise<string> =>
      (
        await prisma.promotion.create({
          data: {
            code,
            nameEn: code,
            type: 'FIXED_AMOUNT',
            value: 1_000n,
            startsAt: ago(30),
            ...overrides,
          },
        })
      ).id;

    const redeem = async (promotionId: string, order: Order): Promise<void> => {
      await prisma.promotionRedemption.create({
        data: {
          promotionId,
          orderId: order.id,
          userId: order.userId ?? '',
          discountPoysha: 1_000n,
        },
      });
    };

    it('counts the codes customers can use now, and those about to stop', async () => {
      await seedPromotion('FOREVER');
      await seedPromotion('NEXTMONTH', { endsAt: ago(-30) });
      await seedPromotion('THISWEEK', { endsAt: ago(-6) });
      await seedPromotion('OVER', { endsAt: ago(1) });
      await seedPromotion('LATER', { startsAt: ago(-1), endsAt: ago(-3) });
      await seedPromotion('OFF', { isActive: false, endsAt: ago(-3) });

      const body = await read<PromotionsBody>('promotions');

      expect([body.running, body.endingSoon]).toEqual([3, 1]);
      expect(body.top).toEqual([]);
    });

    it('lists the five codes used most', async () => {
      for (let index = 0; index < 6; index += 1) {
        const id = await seedPromotion(`CODE${index}`);
        await redeem(id, await seedOrder());
      }

      const { top } = await read<PromotionsBody>('promotions');

      expect(top.map(({ code }) => code)).toEqual(['CODE0', 'CODE1', 'CODE2', 'CODE3', 'CODE4']);
    });

    it('adds up only the orders that went through', async () => {
      const eid = await seedPromotion('EID25');
      const once = await seedPromotion('ONCE');
      await redeem(eid, await seedOrder());
      const refunded = await seedOrder({ paymentStatus: 'PAID' });
      await redeem(eid, refunded);
      await prisma.paymentTransaction.create({
        data: {
          orderId: refunded.id,
          method: 'CASH_ON_DELIVERY',
          direction: 'REFUND',
          status: 'CAPTURED',
          amountPoysha: 5_000n,
          capturedAt: new Date(),
        },
      });
      await redeem(eid, await seedOrder({ status: 'CANCELLED' }));
      await redeem(eid, await seedOrder({ placedAt: ago(10) }));
      await redeem(once, await seedOrder());

      const { top } = await read<PromotionsBody>('promotions?range=7d');

      expect(top).toEqual([
        {
          promotionId: eid,
          code: 'EID25',
          redemptions: 2,
          discountPoysha: 2_000,
          salesPoysha: 25_000,
        },
        {
          promotionId: once,
          code: 'ONCE',
          redemptions: 1,
          discountPoysha: 1_000,
          salesPoysha: 15_000,
        },
      ]);
    });
  });

  describe('GET /admin/dashboard/customers', () => {
    interface CustomersBody {
      firstTime: number;
      returning: number;
      repeatRate: number | null;
      abandonedCarts: { count: number; valuePoysha: number };
    }

    /** A basket of two units last touched `hours` ago. */
    const seedCart = async (userId: string, hours: number): Promise<void> => {
      await prisma.cart.create({
        data: {
          userId,
          items: {
            create: [
              {
                variantId: variant.id,
                quantity: 2,
                unitPricePoyshaAtAdd: 12_000n,
                updatedAt: ago(0, hours),
              },
            ],
          },
        },
      });
    };

    it('tells customers who came back from those who ordered for the first time', async () => {
      const [back, twice, unlucky] = await Promise.all(
        ['back', 'twice', 'unlucky'].map((name) => seedCustomer(`${name}@barakahbazaar.com.bd`)),
      );
      await seedOrder({ userId: back, placedAt: ago(20) });
      await seedOrder({ userId: back });
      await seedOrder({ userId: twice, placedAt: ago(2) });
      await seedOrder({ userId: twice });
      // An earlier order that fell through makes nobody a returning customer.
      await seedOrder({ userId: unlucky, placedAt: ago(20), status: 'CANCELLED' });
      await seedOrder({ userId: unlucky });
      await seedOrder({ status: 'CANCELLED' });

      const body = await read<CustomersBody>('customers?range=7d');

      expect(body).toMatchObject({ firstTime: 2, returning: 1, repeatRate: 33.3 });
    });

    it('counts a basket left for a day, until a week has gone or its owner orders', async () => {
      const owners = await Promise.all(
        ['h23', 'h25', 'd8', 'ordered', 'before'].map((name) =>
          seedCustomer(`cart-${name}@barakahbazaar.com.bd`),
        ),
      );
      const [h23, h25, d8, ordered, before] = owners;
      await seedCart(h23, 23);
      await seedCart(h25, 25);
      await seedCart(d8, 8 * 24);
      await seedCart(ordered, 25);
      await seedOrder({ userId: ordered, placedAt: ago(0, 24) });
      await seedCart(before, 25);
      await seedOrder({ userId: before, placedAt: ago(0, 26) });

      const { abandonedCarts } = await read<CustomersBody>('customers?range=today');

      expect(abandonedCarts).toEqual({ count: 2, valuePoysha: 48_000 });
    });
  });

  describe('GET /admin/dashboard/new-customers', () => {
    it('lists the five newest customers, with no way to contact them', async () => {
      await prisma.user.update({ where: { id: customerId }, data: { createdAt: ago(50) } });
      for (let index = 1; index <= 5; index += 1) {
        const id = await seedCustomer(`fresh-${index}@barakahbazaar.com.bd`);
        await prisma.user.update({
          where: { id },
          data: {
            fullName: `Customer ${index}`,
            phone: `+880170000000${index}`,
            phoneVerifiedAt: index === 1 ? new Date() : null,
            createdAt: ago(index),
          },
        });
      }

      const body = await read<{ items: Record<string, unknown>[] }>(
        'new-customers',
        UserRole.SUPPORT,
      );

      expect(body.items.map(({ fullName }) => fullName)).toEqual([
        'Customer 1',
        'Customer 2',
        'Customer 3',
        'Customer 4',
        'Customer 5',
      ]);
      expect(body.items[0]).toEqual({
        id: expect.any(String),
        fullName: 'Customer 1',
        createdAt: expect.any(String),
        emailVerified: true,
        phoneVerified: true,
      });
      expect(JSON.stringify(body)).not.toMatch(/@|\+880/);
    });
  });

  it('gives zeros and nulls, never NaN, on an empty shop', async () => {
    await clearStore(prisma);
    await prisma.user.delete({ where: { id: customerId } });
    const admin = await signIn(UserRole.SUPER_ADMIN);
    const [catalog, promotions, customers, newest] = await Promise.all(
      ['catalog', 'promotions', 'customers', 'new-customers'].map((section) => get(section, admin)),
    );

    expect(catalog.body).toMatchObject({
      topProducts: [],
      categories: [],
      notSelling: { total: 0, items: [] },
      ratings: { average: null, count: 0, low: [] },
    });
    expect(promotions.body).toMatchObject({ running: 0, endingSoon: 0, top: [] });
    expect(customers.body).toMatchObject({
      firstTime: 0,
      returning: 0,
      repeatRate: null,
      abandonedCarts: { count: 0, valuePoysha: 0 },
    });
    expect(newest.body).toEqual({ items: [] });
  });

  it('keeps each section to its own roles', async () => {
    const allowed: Record<string, UserRole[]> = {
      catalog: [UserRole.SUPER_ADMIN, UserRole.MARKETING],
      promotions: [UserRole.SUPER_ADMIN, UserRole.MARKETING],
      customers: [UserRole.SUPER_ADMIN, UserRole.MARKETING],
      'new-customers': [UserRole.SUPER_ADMIN, UserRole.SUPPORT],
    };
    for (const role of Object.values(UserRole)) {
      const headers = await signIn(role);
      for (const [section, roles] of Object.entries(allowed)) {
        const { status } = await get(section, headers);
        expect([role, section, status]).toEqual([role, section, roles.includes(role) ? 200 : 403]);
      }
    }
  });

  it('refuses a caller who is not signed in, and a range it does not know', async () => {
    const admin = await signIn(UserRole.SUPER_ADMIN);
    for (const section of ['catalog', 'promotions', 'customers', 'new-customers']) {
      expect((await get(section, {})).status).toBe(401);
    }
    for (const section of ['catalog', 'promotions', 'customers']) {
      expect((await get(`${section}?range=365d`, admin)).status).toBe(400);
    }
  });
});
