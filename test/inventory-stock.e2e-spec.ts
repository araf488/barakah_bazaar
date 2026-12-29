import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  Prisma,
  PrismaClient,
  ProductVariant,
  User,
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
process.env.JWT_SECRET = 'e2e-inventory-stock-suite-signing-secret-4141';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-inventory-stock';
const PASSWORD = 'correct horse battery staple';
const HOUR_MS = 60 * 60_000;
const LOCK_POLL_MS = 20;
const LOCK_WAIT_MS = 5_000;
const UNKNOWN_ID = '3f2b8c1e-5d47-4a90-8e6b-1c9d7f0a2b34';

type Headers = Record<string, string>;
interface ProductOptions {
  sku?: string;
  nameBn?: string;
  pack?: string;
  units?: number;
  reserved?: number;
  level?: number | null;
  isActive?: boolean;
  publishedAt?: Date | null;
}

const pluck = (rows: Record<string, unknown>[], key: string): unknown[] =>
  rows.map((row) => row[key]);

/** The routes behind the stock pages, through the real API: SQL, row locks, roles and the ledger. */
describe('Inventory stock (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let variant: ProductVariant;
  let hub: Warehouse;
  let owner: Headers;
  let keeper: Headers;
  let keeperUser: User;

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
    owner = (await signIn('owner', UserRole.SUPER_ADMIN)).headers;
    ({ headers: keeper, user: keeperUser } = await signIn('keeper', UserRole.WAREHOUSE));
  });

  const signIn = async (
    name: string,
    role: UserRole,
  ): Promise<{ headers: Headers; user: User; accessToken: string }> => {
    const email = `${name}@example.com`;
    await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const user = await prisma.user.update({
      where: { email },
      data: { fullName: `Test ${name}` },
    });
    const { accessToken } = await loginAs(app, email, PASSWORD, DEVICE);
    return { headers: authHeaders(accessToken, DEVICE), user, accessToken };
  };

  const get = (path: string, headers: Headers = keeper): request.Test =>
    request(app.getHttpServer()).get(`/api/v1/admin/inventory${path}`).set(headers);

  const send = (
    method: 'post' | 'patch',
    path: string,
    body: object,
    headers: Headers = keeper,
  ): request.Test =>
    request(app.getHttpServer())[method](`/api/v1/admin/inventory${path}`).set(headers).send(body);

  const adjust = (body: object): request.Test =>
    send('post', '/adjustments', {
      warehouseId: hub.id,
      variantId: variant.id,
      reason: 'ADJUSTMENT',
      note: 'Recount',
      ...body,
    });

  /** A product of one pack, stocked at the seeded hub. */
  const addProduct = async (
    nameEn: string,
    { units = 50, reserved = 0, level = null, ...options }: ProductOptions = {},
  ): Promise<ProductVariant> => {
    const { categoryId } = await prisma.product.findUniqueOrThrow({
      where: { id: variant.productId },
    });
    const sku = options.sku ?? `SKU-${nameEn}`;
    const { variants } = await prisma.product.create({
      data: {
        slug: sku.toLowerCase(),
        nameEn,
        nameBn: options.nameBn ?? 'পণ্য',
        categoryId,
        isActive: options.isActive ?? true,
        publishedAt: options.publishedAt === undefined ? new Date() : options.publishedAt,
        variants: {
          create: {
            sku,
            nameEn: options.pack ?? '500g',
            nameBn: '৫০০ গ্রাম',
            pricePoysha: 10_000n,
            unitLabel: '500g',
            inventory: {
              create: {
                warehouseId: hub.id,
                quantityOnHand: units,
                quantityReserved: reserved,
                reorderLevel: level,
              },
            },
          },
        },
      },
      include: { variants: true },
    });
    return variants[0];
  };

  const addBatch = async (
    units: number,
    expiresInHours: number | null,
    extra: Partial<Prisma.InventoryBatchUncheckedCreateInput> = {},
  ): Promise<string> => {
    const { id } = await prisma.inventoryBatch.create({
      data: {
        warehouseId: hub.id,
        variantId: variant.id,
        quantity: units,
        receivedAt: new Date(Date.now() - 240 * HOUR_MS),
        expiresAt: expiresInHours === null ? null : new Date(Date.now() + expiresInHours * HOUR_MS),
        ...extra,
      },
    });
    return id;
  };

  const setShelf = async (onHand: number, reserved = 0): Promise<void> => {
    await prisma.inventory.updateMany({
      where: { variantId: variant.id },
      data: { quantityOnHand: onHand, quantityReserved: reserved },
    });
  };

  const shelf = async (): Promise<[number, number]> => {
    const line = await prisma.inventory.findFirstOrThrow({ where: { variantId: variant.id } });
    return [line.quantityOnHand, line.quantityReserved];
  };

  const unitsIn = async (id: string): Promise<number> =>
    (await prisma.inventoryBatch.findUniqueOrThrow({ where: { id } })).quantity;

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
    throw new Error(`Never saw ${count} requests waiting for a lock`);
  };

  /** Holds the stock row while the requests queue for it, one after the other in this order. */
  const whileStockIsLocked = async (
    requests: (() => request.Test)[],
  ): Promise<request.Response[]> => {
    const { sent } = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM inventory WHERE variant_id = ${variant.id}::uuid FOR UPDATE`;
        const queued: Promise<request.Response>[] = [];
        for (const start of requests) {
          queued.push(start().then((response) => response));
          await waitForBlocked(queued.length);
        }
        return { sent: queued };
      },
      { timeout: 3 * LOCK_WAIT_MS },
    );

    return await Promise.all(sent);
  };

  describe('adjusting a count', () => {
    it('answers with the changed line at a hub with more than 100 lines', async () => {
      const { categoryId } = await prisma.product.findUniqueOrThrow({
        where: { id: variant.productId },
      });
      const filler = await prisma.product.create({
        data: { slug: 'filler', nameEn: 'Filler', nameBn: 'পণ্য', categoryId },
      });
      const packs = await prisma.productVariant.createManyAndReturn({
        data: Array.from({ length: 120 }, (_, index) => ({
          productId: filler.id,
          sku: `FILL-${index}`,
          nameEn: `Pack ${index}`,
          nameBn: 'প্যাক',
          pricePoysha: 1_000n,
          unitLabel: 'pack',
        })),
      });
      await prisma.inventory.createMany({
        data: packs.map(({ id }) => ({ warehouseId: hub.id, variantId: id, quantityOnHand: 1 })),
      });

      const response = await adjust({ delta: 5 });

      expect(response.status).toBeLessThan(300);
      expect(response.body).toMatchObject({
        productId: variant.productId,
        variantId: variant.id,
        sku: 'E2E-BKS-1',
        warehouseNameEn: 'bKash Hub',
        quantityOnHand: 105,
        quantityAvailable: 105,
        isOnSale: true,
      });
    });

    it('refuses units reserved by orders, and an unknown line, changing nothing', async () => {
      await setShelf(10, 4);

      const reserved = await adjust({ delta: -7 });
      const unknown = await adjust({ variantId: UNKNOWN_ID, delta: -1 });

      expect([reserved.status, reserved.body.message]).toEqual([
        409,
        '4 of the 10 units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
      ]);
      expect([unknown.status, unknown.body.message]).toEqual([
        404,
        'No stock has ever been received for this variant at this warehouse.',
      ]);
      expect(await shelf()).toEqual([10, 4]);
      expect(await prisma.stockMovement.count()).toBe(0);
    });

    it('does not deadlock with a dispatch of the same stock', async () => {
      const batch = await addBatch(10, 48);
      await setShelf(10);
      const buyer = await signIn('buyer', UserRole.CUSTOMER);
      const order = await placeOrder(
        app,
        { accessToken: buyer.accessToken, deviceId: DEVICE },
        { variantId: variant.id, quantity: 3 },
        'CASH_ON_DELIVERY',
      );
      await prisma.order.update({ where: { id: order.id }, data: { status: 'PICKING' } });
      const { headers: ops } = await signIn('ops', UserRole.OPS);

      const [dispatched, adjusted] = await whileStockIsLocked([
        () =>
          request(app.getHttpServer())
            .patch(`/api/v1/admin/orders/${order.id}/status`)
            .set(ops)
            .send({ status: 'DISPATCHED' }),
        () => adjust({ delta: -2, reason: 'DAMAGE' }),
      ]);

      expect(dispatched.status).toBe(200);
      expect(adjusted.status).toBeLessThan(300);
      expect(await shelf()).toEqual([5, 0]);
      expect(await unitsIn(batch)).toBe(5);
    });

    it.each([
      ['a reason that belongs to orders', { delta: -1, reason: 'SALE' }],
      ['no change', { delta: 0 }],
      ['no note', { delta: -1, note: ' ' }],
      ['an id that is not one', { delta: -1, variantId: 'var-1' }],
    ])('answers 400 to %s', async (_label, body) => {
      expect((await adjust(body)).status).toBe(400);
      expect(await shelf()).toEqual([100, 0]);
    });
  });

  describe('listing stock', () => {
    const skus = async (path: string): Promise<{ total: number; skus: string[] }> => {
      const { status, body } = await get(path);
      expect([path, status]).toEqual([path, 200]);
      return {
        total: body.meta.totalItems,
        skus: (body.items as { sku: string }[]).map(({ sku }) => sku),
      };
    };

    it('filters by level in the database: five by default, off at zero, or the hub’s own', async () => {
      await addProduct('Default at five', { sku: 'FIVE', units: 7, reserved: 2 });
      await addProduct('Default at six', { sku: 'SIX', units: 6 });
      await addProduct('Alert off', { sku: 'OFF', units: 1, level: 0 });
      await addProduct('Own level', { sku: 'OWN', units: 20, level: 20 });
      await addProduct('Gone', { sku: 'GONE', units: 3, reserved: 3 });
      await addProduct('Gone, alert off', { sku: 'GONE-OFF', units: 0, level: 0 });
      await addProduct('Draft', { sku: 'DRAFT', units: 0, publishedAt: null });
      await addProduct('Switched off', { sku: 'INACTIVE', units: 2, isActive: false });

      expect(await skus('?level=low')).toEqual({ total: 2, skus: ['FIVE', 'OWN'] });
      expect(await skus('?level=out')).toEqual({ total: 2, skus: ['GONE', 'GONE-OFF'] });
      expect((await skus('')).total).toBe(9);
      await prisma.warehouse.update({ where: { id: hub.id }, data: { isActive: false } });
      expect((await skus('?level=low')).total).toBe(0);
    });

    it('counts every match, whatever the page holds', async () => {
      for (const index of [1, 2, 3, 4, 5]) {
        await addProduct(`Low ${index}`, { sku: `LOW-${index}`, units: index });
      }

      expect(await skus('?level=low&limit=2')).toEqual({ total: 5, skus: ['LOW-1', 'LOW-2'] });
      expect(await skus('?level=low&limit=2&page=3')).toEqual({ total: 5, skus: ['LOW-5'] });
      expect(await skus('?level=low&limit=2&page=9')).toEqual({ total: 5, skus: [] });
    });

    it('shows the same numbers as the dashboard', async () => {
      await addProduct('Low', { units: 2 });
      await addProduct('Also low', { units: 40, level: 40 });
      await addProduct('Out', { units: 0 });

      const { body } = await request(app.getHttpServer())
        .get('/api/v1/admin/dashboard/stock')
        .set(keeper);

      expect([body.low.total, body.outOfStock.total]).toEqual([2, 1]);
      expect((await skus('?level=low')).total).toBe(2);
      expect((await skus('?level=out')).total).toBe(1);
    });

    it('finds words in any name or the SKU, and takes % and _ as they are', async () => {
      await addProduct('Premium Almonds', { sku: 'ALM-500', nameBn: 'কাঠবাদাম' });
      await addProduct('Almond Oil 100%', { sku: 'OIL_1', pack: '1 litre' });

      const found = async (search: string): Promise<string[]> =>
        (await skus(`?search=${encodeURIComponent(search)}`)).skus;

      expect(await found('almond')).toEqual(['OIL_1', 'ALM-500']);
      expect(await found('500g ALMONDS')).toEqual(['ALM-500']);
      expect(await found('কাঠবাদাম')).toEqual(['ALM-500']);
      expect(await found('alm-5')).toEqual(['ALM-500']);
      expect(await found('%')).toEqual(['OIL_1']);
      expect(await found('_')).toEqual(['OIL_1']);
      expect(await found("almond' OR 1=1")).toEqual([]);
    });

    it('lists what expires soon, expired first, ignoring batches that are used up', async () => {
      const soon = await addProduct('Soon', { sku: 'SOON' });
      const gone = await addProduct('Expired', { sku: 'EXPIRED' });
      const later = await addProduct('Later', { sku: 'LATER' });
      await addBatch(5, 48, { variantId: soon.id });
      await addBatch(5, -1, { variantId: gone.id });
      await addBatch(5, 24 * 30, { variantId: later.id });
      await addBatch(0, 24, { variantId: later.id });

      expect(await skus('?expiringWithinDays=7')).toEqual({ total: 2, skus: ['EXPIRED', 'SOON'] });
    });

    it('narrows to one hub', async () => {
      const other = await prisma.warehouse.create({
        data: { ...hub, id: undefined, code: 'DHK-TWO', nameEn: 'Second hub' },
      });
      await prisma.inventory.create({
        data: { warehouseId: other.id, variantId: variant.id, quantityOnHand: 3 },
      });

      expect((await skus('')).total).toBe(2);
      expect((await skus(`?warehouseId=${other.id}`)).total).toBe(1);
    });

    it('answers 400 to a filter it does not know', async () => {
      for (const query of [
        'level=empty',
        'warehouseId=x',
        'expiringWithinDays=a',
        'lowStockOnly=true',
      ]) {
        expect([query, (await get(`?${query}`)).status]).toEqual([query, 400]);
      }
    });
  });

  describe('one product', () => {
    it('shows its packs and hubs, and 404 for one that does not exist', async () => {
      await prisma.productVariant.create({
        data: {
          productId: variant.productId,
          sku: 'NEVER',
          nameEn: '5 kg',
          nameBn: '৫ কেজি',
          pricePoysha: 1n,
          unitLabel: '5kg',
        },
      });

      const { status, body } = await get(`/products/${variant.productId}`);
      const missing = await get(`/products/${UNKNOWN_ID}`);

      expect(status).toBe(200);
      expect(body).toMatchObject({ nameEn: 'bKash Product', isOnSale: true, isPerishable: false });
      expect(pluck(body.variants, 'sku')).toEqual(['E2E-BKS-1', 'NEVER']);
      expect(pluck(body.lines, 'sku')).toEqual(['E2E-BKS-1']);
      expect([missing.status, missing.body.message]).toEqual([404, 'Product was not found.']);
    });

    it('lists batches in the order they sell, and used-up ones apart', async () => {
      const undated = await addBatch(1, null);
      const fresh = await addBatch(2, 48);
      const expired = await addBatch(3, -1);
      const used = await addBatch(0, 24);
      const path = `/products/${variant.productId}/batches`;
      const ids = async (query = ''): Promise<unknown[]> =>
        pluck((await get(`${path}${query}`)).body.items, 'id');

      expect(await ids()).toEqual([expired, fresh, undated]);
      expect(await ids('?state=empty')).toEqual([used]);
      expect(await ids(`?variantId=${UNKNOWN_ID}`)).toEqual([]);
      expect(pluck((await get(path)).body.items, 'isExpired')).toEqual([true, false, false]);
    });

    it('says who changed the count, and leaves out holds that moved nothing', async () => {
      await adjust({ delta: -2, reason: 'DAMAGE', note: 'Crushed' });
      await prisma.stockMovement.create({
        data: { warehouseId: hub.id, variantId: variant.id, delta: 0, reason: 'RESERVED' },
      });
      await prisma.stockMovement.create({
        data: { warehouseId: hub.id, variantId: variant.id, delta: -1, reason: 'SALE' },
      });

      const { body } = await get(`/products/${variant.productId}/movements`);

      expect(body.meta.totalItems).toBe(2);
      expect(body.items).toMatchObject([
        { delta: -1, reason: 'SALE', actorName: null },
        { delta: -2, reason: 'DAMAGE', note: 'Crushed', actorName: 'Test keeper' },
      ]);
    });

    it('finds packs to receive, drafts included and switched-off ones left out', async () => {
      await addProduct('Almond draft', { sku: 'ALM-D', publishedAt: null });
      await addProduct('Almond old', { sku: 'ALM-O', isActive: false });

      const { status, body } = await get('/variants?search=almond');

      expect(status).toBe(200);
      expect(body).toEqual([
        expect.objectContaining({
          sku: 'ALM-D',
          productNameEn: 'Almond draft',
          isPerishable: false,
        }),
      ]);
    });
  });

  describe('writing off a batch', () => {
    const writeOff = (id: string, body: object = { reason: 'EXPIRY' }): request.Test =>
      send('post', `/batches/${id}/write-off`, body);

    it('empties that batch and no other, and records who did it', async () => {
      const older = await addBatch(5, -48);
      const chosen = await addBatch(4, -1);
      await setShelf(20);

      const response = await writeOff(chosen);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ quantityOnHand: 16, quantityExpired: 5 });
      expect([await unitsIn(older), await unitsIn(chosen)]).toEqual([5, 0]);
      expect(await prisma.stockMovement.findMany()).toMatchObject([
        { delta: -4, reason: 'EXPIRY', batchId: chosen, actorId: keeperUser.id },
      ]);
    });

    it('takes part of a batch, and never more than it holds', async () => {
      const batch = await addBatch(4, 48);

      const part = await writeOff(batch, { reason: 'DAMAGE', quantity: 1, note: 'Wet' });
      const tooMany = await writeOff(batch, { reason: 'DAMAGE', quantity: 4 });

      expect(part.body.quantityOnHand).toBe(99);
      expect([tooMany.status, tooMany.body.message]).toEqual([
        409,
        'This batch has 3 units left. Reload the page and try again.',
      ]);
      expect(await shelf()).toEqual([99, 0]);
    });

    it('takes the units once when the button is pressed twice', async () => {
      const batch = await addBatch(4, -1);

      const responses = await whileStockIsLocked([() => writeOff(batch), () => writeOff(batch)]);

      expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
      expect(await shelf()).toEqual([96, 0]);
      expect(await prisma.stockMovement.count()).toBe(1);
    });

    it('refuses units reserved by orders, an unknown batch and a bad reason', async () => {
      const batch = await addBatch(8, -1);
      await setShelf(10, 3);

      const reserved = await writeOff(batch);

      expect([reserved.status, reserved.body.message]).toEqual([
        409,
        '3 of the 10 units on hand are reserved for open orders and cannot be removed until those are sent or cancelled.',
      ]);
      expect((await writeOff(UNKNOWN_ID)).status).toBe(404);
      expect((await writeOff('b-1')).status).toBe(400);
      expect((await writeOff(batch, { reason: 'ADJUSTMENT' })).status).toBe(400);
      expect([await unitsIn(batch), ...(await shelf())]).toEqual([8, 10, 3]);
    });
  });

  describe('the low-stock level', () => {
    const setLevel = (reorderLevel: unknown, variantId = variant.id): request.Test =>
      send('patch', `/warehouses/${hub.id}/variants/${variantId}/low-level`, { reorderLevel });

    it('is set, turned off and cleared, each written to the audit log once', async () => {
      await setShelf(8);

      const seen: unknown[] = [];
      for (const level of [8, 8, 0, null]) {
        const { status, body } = await setLevel(level);
        seen.push([status, body.reorderLevel, body.isLow]);
      }

      expect(seen).toEqual([
        [200, 8, true],
        [200, 8, true],
        [200, 0, false],
        [200, null, false],
      ]);
      const audits = await prisma.adminAuditLog.findMany({
        where: { action: 'stock.low_level_changed' },
        orderBy: { createdAt: 'asc' },
      });
      expect(audits).toMatchObject([
        { before: { reorderLevel: null }, after: { warehouseId: hub.id, reorderLevel: 8 } },
        { before: { reorderLevel: 8 }, after: { reorderLevel: 0 } },
        { before: { reorderLevel: 0 }, after: { reorderLevel: null } },
      ]);
      expect(audits[0]).toMatchObject({
        actorId: keeperUser.id,
        entityType: 'ProductVariant',
        entityId: variant.id,
      });
    });

    it('refuses a bad level, and a pack the hub never stocked', async () => {
      expect((await setLevel(-1)).status).toBe(400);
      expect((await setLevel(undefined)).status).toBe(400);
      expect((await setLevel(3, UNKNOWN_ID)).status).toBe(404);
    });
  });

  describe('purchase cost', () => {
    const COST = 4_321;

    it('is changed by the owner, on a used-up batch too, and written to the audit log', async () => {
      const batch = await addBatch(0, null, { unitCostPoysha: 4_000n });

      const changed = await send(
        'patch',
        `/batches/${batch}/cost`,
        { unitCostPoysha: COST },
        owner,
      );
      const same = await send('patch', `/batches/${batch}/cost`, { unitCostPoysha: COST }, owner);
      const missing = await send(
        'patch',
        `/batches/${UNKNOWN_ID}/cost`,
        { unitCostPoysha: 1 },
        owner,
      );

      expect([changed.status, changed.body]).toEqual([200, { id: batch, unitCostPoysha: COST }]);
      expect([same.status, missing.status]).toEqual([200, 404]);
      expect(
        await prisma.adminAuditLog.findMany({ where: { action: 'stock.cost_changed' } }),
      ).toMatchObject([
        { before: { batchId: batch, unitCostPoysha: 4000 }, after: { unitCostPoysha: COST } },
      ]);
      const listed = await get(`/products/${variant.productId}/batches?state=empty`, owner);
      expect(listed.body.items[0].unitCostPoysha).toBe(COST);
    });

    it('is entered by warehouse staff, who never see it again', async () => {
      const received = await send('post', '/receipts', {
        warehouseId: hub.id,
        variantId: variant.id,
        quantity: 5,
        unitCostPoysha: COST,
      });
      const { id } = await prisma.inventoryBatch.findFirstOrThrow({
        where: { unitCostPoysha: BigInt(COST) },
      });
      const product = `/products/${variant.productId}`;
      const responses = [
        received,
        await get(''),
        await get('/variants'),
        await get(product),
        await get(`${product}/batches`),
        await get(`${product}/movements`),
        await adjust({ delta: 1 }),
        await send('patch', `/warehouses/${hub.id}/variants/${variant.id}/low-level`, {
          reorderLevel: 3,
        }),
        await send('post', `/batches/${id}/write-off`, { reason: 'DAMAGE', quantity: 1 }),
      ];
      const change = await send('patch', `/batches/${id}/cost`, { unitCostPoysha: 1 });

      for (const { status, text } of responses) {
        expect(status).toBeLessThan(300);
        expect(text).not.toMatch(/cost|4321/i);
      }
      expect(change.status).toBe(403);
      expect(
        (await prisma.inventoryBatch.findUniqueOrThrow({ where: { id } })).unitCostPoysha,
      ).toBe(4321n);
    });
  });

  it('answers the owner and warehouse staff only, signed in', async () => {
    const batch = await addBatch(5, null);
    const product = `/products/${variant.productId}`;
    const calls: [string, (headers: Headers) => request.Test][] = [
      ...['', '/variants', product, `${product}/batches`, `${product}/movements`].map(
        (path): [string, (headers: Headers) => request.Test] => [
          path,
          (headers) => get(path, headers),
        ],
      ),
      ['write-off', (h) => send('post', `/batches/${batch}/write-off`, { reason: 'EXPIRY' }, h)],
      ['cost', (h) => send('patch', `/batches/${batch}/cost`, { unitCostPoysha: 1 }, h)],
      [
        'low-level',
        (h) =>
          send(
            'patch',
            `/warehouses/${hub.id}/variants/${variant.id}/low-level`,
            { reorderLevel: 1 },
            h,
          ),
      ],
      ['receipts', (h) => send('post', '/receipts', {}, h)],
      ['adjustments', (h) => send('post', '/adjustments', {}, h)],
      ['new hub', (h) => send('post', '/warehouses', {}, h)],
      ['edit hub', (h) => send('patch', `/warehouses/${hub.id}`, { nameEn: 'Taken over' }, h)],
      ['close hub', (h) => send('patch', `/warehouses/${hub.id}/deactivate`, {}, h)],
      ['reopen hub', (h) => send('patch', `/warehouses/${hub.id}/reactivate`, {}, h)],
    ];
    const others = [{}, (await signIn('customer', UserRole.CUSTOMER)).headers];
    for (const role of [UserRole.OPS, UserRole.MARKETING, UserRole.SUPPORT]) {
      others.push((await signIn(role.toLowerCase(), role)).headers);
    }

    for (const [name, call] of calls) {
      const statuses: number[] = [];
      for (const headers of others) {
        statuses.push((await call(headers)).status);
      }
      expect([name, statuses]).toEqual([name, [401, 403, 403, 403, 403]]);
    }
    expect(await unitsIn(batch)).toBe(5);
    expect(await prisma.warehouse.findUniqueOrThrow({ where: { id: hub.id } })).toMatchObject({
      nameEn: hub.nameEn,
      isActive: true,
    });
  });

  it('shows the hub list to operations staff too, who set delivery slots', async () => {
    const statuses: Record<string, number> = {
      nobody: (await get('/warehouses?includeInactive=true', {})).status,
    };
    for (const role of [UserRole.CUSTOMER, UserRole.MARKETING, UserRole.SUPPORT, UserRole.OPS]) {
      const { headers } = await signIn(`hubs-${role.toLowerCase()}`, role);
      const answer = await get('/warehouses?includeInactive=true', headers);
      statuses[role] = answer.status;
      if (role === UserRole.OPS) {
        expect(answer.body).toEqual([expect.objectContaining({ id: hub.id, nameEn: hub.nameEn })]);
      }
    }

    expect(statuses).toEqual({
      nobody: 401,
      CUSTOMER: 403,
      MARKETING: 403,
      SUPPORT: 403,
      OPS: 200,
    });
  });
});
