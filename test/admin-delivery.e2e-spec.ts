import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { calendarDay, DAY_MS, dhakaDate } from '../src/common/time/dhaka-clock';
import {
  AdminAuditLog,
  DeliverySlot,
  OrderStatus,
  PaymentMethod,
  PrismaClient,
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
process.env.EMAIL_PROVIDER = 'noop';
process.env.AUTH_SETTINGS_CACHE_SECONDS = '0';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-admin-delivery-suite-signing-secret-6161';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-admin-delivery';
const PASSWORD = 'correct horse battery staple';
const ZONES = '/api/v1/admin/delivery/zones';
const SLOTS = `${ZONES}/slots`;
const NO_SUCH_ID = '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f';

/** The zones the seed migration writes. */
const DHAKA_CITY = '11111111-0000-4000-8000-000000000001';
const CHATTOGRAM = '11111111-0000-4000-8000-000000000003';
const REST = '11111111-0000-4000-8000-000000000004';
const REST_FEE = 13_000;
const CHATTOGRAM_FEE = 10_000;

/** An address in no seeded zone, so only the default can price it. */
const UNZONED = { division: 'Khulna', district: 'Khulna', unit: 'Dumuria', subtotalPoysha: 50_000 };

const NEEDED =
  'This is the default zone, and there must always be one. Make another zone the default instead.';
const MUST_BE_ON =
  'The default zone must be switched on: it sets the fee for every address no other zone covers.';
const HAS_ORDERS =
  'Orders still to deliver in this slot: 1. Its time, days, hub and cold transport cannot change until they are done. Switch it off and add another slot instead.';

const LOCK_WAIT_TIMEOUT_MS = 10_000;
const LOCK_POLL_MS = 25;

describe('Delivery administration (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let hub: Warehouse;
  let userId: string;
  let headers: Record<string, string>;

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
        await seedZones();
        await setStaffMfaRequired(true);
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
    await seedZones();
    await setStaffMfaRequired(false);
    ({ hub } = await seedStore(prisma));
    ({ id: userId, headers } = await signedIn('delivery-ops@barakahbazaar.com.bd', UserRole.OPS));
  });

  /** Puts back what the seed migration wrote: other suites price their orders with it. */
  const seedZones = async (): Promise<void> => {
    const file = '../prisma/migrations/20260831210000_seed_delivery_zones/migration.sql';
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "public"."delivery_zones" CASCADE');
    for (const statement of readFileSync(join(__dirname, file), 'utf8').split(/;\s*$/m)) {
      if (statement.includes('INSERT INTO')) {
        await prisma.$executeRawUnsafe(statement);
      }
    }
  };

  const setStaffMfaRequired = async (staffMfaRequired: boolean): Promise<void> => {
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, staffMfaRequired },
      update: { staffMfaRequired },
    });
  };

  const signedIn = async (email: string, role: UserRole) => {
    const user = await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const { accessToken } = await loginAs(app, email, PASSWORD, DEVICE);
    return { id: user.id, headers: authHeaders(accessToken, DEVICE) };
  };

  const post = (path: string, body: object): request.Test =>
    request(app.getHttpServer()).post(path).set(headers).send(body);

  const patch = (path: string, body: object): request.Test =>
    request(app.getHttpServer()).patch(path).set(headers).send(body);

  const quote = (): request.Test => post('/api/v1/delivery/quote', UNZONED);

  /** The delivery rows only: signing in writes its own. */
  const audits = (): Promise<AdminAuditLog[]> =>
    prisma.adminAuditLog.findMany({
      where: { entityType: { in: ['DeliveryZone', 'DeliverySlot'] } },
    });

  const defaults = async (): Promise<string[]> => {
    const zones = await prisma.deliveryZone.findMany({ where: { isDefault: true } });
    return zones.map((zone) => zone.id);
  };

  /** Waits until `count` statements of this database wait on one kind of lock. */
  const untilBlocked = async (waitEvent: string, waiters: number): Promise<void> => {
    const deadline = Date.now() + LOCK_WAIT_TIMEOUT_MS;
    for (;;) {
      const [{ count }] = await prisma.$queryRaw<{ count: number }[]>`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event = ${waitEvent}
          AND query NOT LIKE '%pg_advisory_lock(%'`;
      if (count >= waiters) {
        return;
      }
      if (Date.now() > deadline) {
        throw new Error(`Only ${count} of ${waiters} statements reached the lock`);
      }
      await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
    }
  };

  /** Holds the zone lock until both requests wait for it, so neither saw the other's change. */
  const atOnce = async (one: request.Test, other: request.Test): Promise<request.Response[]> => {
    let pending: Promise<request.Response[]> | undefined;
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(7301002::bigint)`;
        pending = Promise.all([one, other]);
        await untilBlocked('advisory', 2);
      },
      { timeout: LOCK_WAIT_TIMEOUT_MS + 5_000 },
    );
    return pending as Promise<request.Response[]>;
  };

  describe('the default zone', () => {
    it('is still the default after an edit that does not mention it', async () => {
      const response = await patch(`${ZONES}/${REST}`, { nameEn: 'Everywhere else' });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: REST,
        nameEn: 'Everywhere else',
        nameBn: 'বাংলাদেশের বাকি অংশ',
        feePoysha: REST_FEE,
        freeAbovePoysha: null,
        isDefault: true,
        isActive: true,
        sortOrder: 9,
        rules: [],
      });
      expect((await quote()).body.feePoysha).toBe(REST_FEE);
    });

    it.each([
      ['unmarked', { isDefault: false }, NEEDED],
      ['switched off', { isActive: false }, MUST_BE_ON],
      ['both', { isDefault: false, isActive: false }, NEEDED],
    ])('cannot be %s, and an address in no zone keeps its price', async (_case, body, message) => {
      const response = await patch(`${ZONES}/${REST}`, body);

      expect(response.status).toBe(409);
      expect(response.body.message).toBe(message);
      expect(await defaults()).toEqual([REST]);
      expect(await audits()).toEqual([]);
      const priced = await quote();
      expect(priced.status).toBe(201);
      expect(priced.body.feePoysha).toBe(REST_FEE);
    });

    it('moves in one step, and both zones are in the audit trail', async () => {
      const response = await patch(`${ZONES}/${CHATTOGRAM}`, { isDefault: true });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ id: CHATTOGRAM, isDefault: true, isActive: true });
      // Its own places came through an edit that did not name them.
      expect(response.body.rules).toEqual([
        { division: 'Chattogram', district: 'Chattogram', unit: null },
      ]);
      expect(await defaults()).toEqual([CHATTOGRAM]);
      expect((await quote()).body.feePoysha).toBe(CHATTOGRAM_FEE);

      const rows = await audits();
      expect(rows.map((row) => row.action)).toEqual([
        'delivery_zone.updated',
        'delivery_zone.updated',
      ]);
      const sides = rows.map(({ entityId, before, after }) => ({
        entityId,
        before: (before as { isDefault: boolean }).isDefault,
        after: (after as { isDefault: boolean }).isDefault,
      }));
      expect(sides).toEqual(
        expect.arrayContaining([
          { entityId: REST, before: true, after: false },
          { entityId: CHATTOGRAM, before: false, after: true },
        ]),
      );
    });

    it('cannot move to a zone that is switched off, unless it is switched on with it', async () => {
      await prisma.deliveryZone.update({ where: { id: CHATTOGRAM }, data: { isActive: false } });

      const refused = await patch(`${ZONES}/${CHATTOGRAM}`, { isDefault: true });
      expect(refused.status).toBe(409);
      expect(refused.body.message).toBe(MUST_BE_ON);
      expect(await defaults()).toEqual([REST]);

      const both = await patch(`${ZONES}/${CHATTOGRAM}`, { isDefault: true, isActive: true });
      expect(both.status).toBe(200);
      expect(await defaults()).toEqual([CHATTOGRAM]);
    });

    it('can be a new zone', async () => {
      const response = await post(ZONES, { nameEn: 'New rest', feePoysha: 1, isDefault: true });

      expect(response.status).toBe(201);
      expect(await defaults()).toEqual([response.body.id]);

      const off = await post(ZONES, {
        nameEn: 'Off',
        feePoysha: 1,
        isDefault: true,
        isActive: false,
      });
      expect(off.status).toBe(400);
      expect(off.body.message).toBe(MUST_BE_ON);
      expect(await defaults()).toEqual([response.body.id]);
    });

    it('is one zone after two people move it at once', async () => {
      const [one, other] = await atOnce(
        patch(`${ZONES}/${CHATTOGRAM}`, { isDefault: true }),
        patch(`${ZONES}/${DHAKA_CITY}`, { isDefault: true }),
      );

      expect([one.status, other.status]).toEqual([200, 200]);
      const [winner, ...more] = await defaults();
      expect(more).toEqual([]);
      expect([CHATTOGRAM, DHAKA_CITY]).toContain(winner);
    });

    it('never leaves an address in no zone without a price while it moves', async () => {
      const answers: request.Response[] = [];
      let moving = true;
      const asking = (async () => {
        while (moving) {
          answers.push(await quote());
        }
      })();
      for (const id of [CHATTOGRAM, REST, DHAKA_CITY, REST, CHATTOGRAM, REST]) {
        expect((await patch(`${ZONES}/${id}`, { isDefault: true })).status).toBe(200);
      }
      moving = false;
      await asking;

      expect(answers.length).toBeGreaterThan(5);
      expect(answers.filter((answer) => answer.status !== 201)).toEqual([]);
    });

    it('is held to one by the database itself', async () => {
      await expect(
        prisma.deliveryZone.update({ where: { id: CHATTOGRAM }, data: { isDefault: true } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });
  });

  describe('the places of a zone', () => {
    it('refuses one another zone has, and keeps its own', async () => {
      const place = { division: 'Dhaka', district: 'Gazipur' };

      const response = await patch(`${ZONES}/${CHATTOGRAM}`, { rules: [place] });

      expect(response.status).toBe(409);
      expect(response.body.message).toBe('That place already belongs to another delivery zone.');
      const rules = await prisma.deliveryZoneRule.findMany({ where: { zoneId: CHATTOGRAM } });
      expect(rules.map((rule) => rule.district)).toEqual(['Chattogram']);
    });

    it('may send its own places back with one more', async () => {
      const rules = [
        { division: 'Chattogram', district: 'Chattogram', unit: null },
        { division: 'Khulna', district: null, unit: null },
      ];

      const response = await patch(`${ZONES}/${CHATTOGRAM}`, { rules });

      expect(response.status).toBe(200);
      expect(response.body.rules).toEqual(expect.arrayContaining(rules));
      expect((await quote()).body.feePoysha).toBe(CHATTOGRAM_FEE);
    });

    it('go to one of two people who claim the same one at once', async () => {
      const zone = (nameEn: string) => ({
        nameEn,
        feePoysha: 1,
        rules: [{ division: 'Khulna', district: 'Khulna' }],
      });

      const both = await atOnce(post(ZONES, zone('One')), post(ZONES, zone('Other')));

      expect(both.map((response) => response.status).sort((a, b) => a - b)).toEqual([201, 409]);
      const loser = both.find((response) => response.status === 409);
      expect(loser?.body.message).toBe('That place already belongs to another delivery zone.');
    });
  });

  describe('a zone request that cannot be carried out', () => {
    it('answers 404 for a zone that does not exist', async () => {
      const response = await patch(`${ZONES}/${NO_SUCH_ID}`, { nameEn: 'X' });

      expect(response.status).toBe(404);
      expect(response.body.message).toBe('Delivery zone was not found.');
    });

    it('answers 400 for a place named twice', async () => {
      const place = { division: 'Khulna', district: 'Khulna' };

      const response = await post(ZONES, { nameEn: 'X', feePoysha: 1, rules: [place, place] });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('The same place is named twice. Name each place once.');
    });

    it.each([
      ['a free-delivery level of 0', { freeAbovePoysha: 0 }],
      ['a negative fee', { feePoysha: -1 }],
      ['a fee too big to store', { feePoysha: 1e300 }],
      ['a free-delivery level too big to store', { freeAbovePoysha: 1e300 }],
      ['an order too big to store', { sortOrder: 3_000_000_000 }],
      ['no name at all', { nameEn: null }],
      ['a blank name', { nameEn: '  ' }],
      ['a blank Bangla name', { nameBn: '' }],
      ['a fee sent as null', { feePoysha: null }],
      [
        'a blank district, which would match no address',
        { rules: [{ division: 'Dhaka', district: '' }] },
      ],
    ])('answers 400 for %s, on a new zone and on an edit', async (_case, wrong) => {
      const made = await post(ZONES, { nameEn: 'X', feePoysha: 1, ...wrong });
      const edited = await patch(`${ZONES}/${CHATTOGRAM}`, wrong);

      expect([made.status, edited.status]).toEqual([400, 400]);
      expect(await prisma.deliveryZone.count()).toBe(4);
      expect(await audits()).toEqual([]);
    });
  });

  describe('a delivery slot', () => {
    let slot: DeliverySlot;

    const slotBody = () => ({
      warehouseId: hub.id,
      labelEn: 'Morning',
      labelBn: 'সকাল',
      startMinute: 540,
      endMinute: 660,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      capacity: 20,
      cutoffMinutes: 120,
      supportsPerishable: true,
      sortOrder: 3,
    });

    const orderData = (status: OrderStatus, daysFromNow: number) => ({
      orderNumber: `E2E-DLV-${status}-${daysFromNow}`,
      userId,
      warehouseId: hub.id,
      status,
      paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
      recipientName: 'Rahim Uddin',
      phone: '+8801712345678',
      division: 'Dhaka',
      district: 'Dhaka',
      upazila: 'Savar',
      addressLine: 'House 12, Road 4',
      subtotalPoysha: 15_000n,
      deliveryFeePoysha: 6_000n,
      discountPoysha: 0n,
      totalPoysha: 21_000n,
      deliverySlotId: slot.id,
      deliveryDate: calendarDay(dhakaDate(new Date(Date.now() + daysFromNow * DAY_MS))),
    });

    const book = (status: OrderStatus, daysFromNow = 1) =>
      prisma.order.create({ data: orderData(status, daysFromNow) });

    const stored = () => prisma.deliverySlot.findUniqueOrThrow({ where: { id: slot.id } });

    const promises = async (): Promise<[string, object][]> => {
      const other = await prisma.warehouse.create({
        data: {
          code: 'CTG-E2E',
          nameEn: 'Other hub',
          division: 'Chattogram',
          district: 'Chattogram',
          upazila: 'Kotwali',
          addressLine: 'Road 1',
        },
      });
      return [
        ['start', { startMinute: 600 }],
        ['end', { endMinute: 720 }],
        ['days', { daysOfWeek: [0, 1] }],
        ['hub', { warehouseId: other.id }],
        ['cold transport', { supportsPerishable: false }],
      ];
    };

    beforeEach(async () => {
      slot = await prisma.deliverySlot.create({ data: slotBody() });
    });

    it('keeps what an edit does not mention', async () => {
      const response = await patch(`${SLOTS}/${slot.id}`, { capacity: 5 });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ...slotBody(),
        id: slot.id,
        capacity: 5,
        isActive: true,
        openOrders: 0,
      });
    });

    it('keeps its time, days, hub and cold transport while an order waits for them', async () => {
      await book(OrderStatus.CONFIRMED);

      for (const [what, change] of await promises()) {
        const response = await patch(`${SLOTS}/${slot.id}`, change);
        expect({ what, status: response.status, message: response.body.message }).toEqual({
          what,
          status: 409,
          message: HAS_ORDERS,
        });
      }
      expect(await stored()).toEqual(slot);
      expect(await audits()).toEqual([]);
    });

    it('may still change its label, capacity and cutoff, and be switched off', async () => {
      await book(OrderStatus.PLACED);
      const body = { ...slotBody(), labelEn: 'Early', capacity: 1, cutoffMinutes: 0 };

      const response = await patch(`${SLOTS}/${slot.id}`, { ...body, isActive: false });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ ...body, id: slot.id, isActive: false, openOrders: 1 });
    });

    it('is held by a late order too, and by nothing that is finished', async () => {
      const late = await book(OrderStatus.DISPATCHED, -3);
      const change = { startMinute: 600 };
      expect((await patch(`${SLOTS}/${slot.id}`, change)).status).toBe(409);

      await prisma.order.update({ where: { id: late.id }, data: { status: 'DELIVERED' } });
      await book(OrderStatus.CANCELLED);
      await book(OrderStatus.REFUNDED);
      expect((await patch(`${SLOTS}/${slot.id}`, change)).status).toBe(200);
      expect((await stored()).startMinute).toBe(600);
    });

    it('waits for an order being written, then refuses', async () => {
      let pending: Promise<request.Response> | undefined;
      await prisma.$transaction(
        async (tx) => {
          await tx.order.create({ data: orderData(OrderStatus.PLACED, 1) });
          pending = patch(`${SLOTS}/${slot.id}`, { startMinute: 600 }).then((answer) => answer);
          await untilBlocked('transactionid', 1);
        },
        { timeout: LOCK_WAIT_TIMEOUT_MS + 5_000 },
      );
      const response = await pending;

      expect(response?.status).toBe(409);
      expect(response?.body.message).toBe(HAS_ORDERS);
      expect((await stored()).startMinute).toBe(540);
    });

    it('is listed with the orders that wait for it', async () => {
      await book(OrderStatus.PLACED);
      await book(OrderStatus.PICKING);
      await book(OrderStatus.DELIVERED);

      const response = await request(app.getHttpServer()).get(SLOTS).set(headers);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([
        { ...slotBody(), id: slot.id, isActive: true, openOrders: 2 },
      ]);
    });

    it('records both sides of an edit', async () => {
      await patch(`${SLOTS}/${slot.id}`, { startMinute: 600 });

      const [row, ...more] = await audits();
      expect(more).toEqual([]);
      expect(row).toMatchObject({
        action: 'delivery_slot.updated',
        entityType: 'DeliverySlot',
        entityId: slot.id,
        actorRole: 'OPS',
        before: { startMinute: 540 },
        after: { startMinute: 600 },
      });
    });

    it('answers 404 for a slot or a hub that does not exist', async () => {
      const noSlot = await patch(`${SLOTS}/${NO_SUCH_ID}`, { capacity: 5 });
      const noHub = await patch(`${SLOTS}/${slot.id}`, { warehouseId: NO_SUCH_ID });
      const newAtNoHub = await post(SLOTS, { ...slotBody(), warehouseId: NO_SUCH_ID });

      expect([noSlot.status, noSlot.body.message]).toEqual([404, 'Delivery slot was not found.']);
      expect([noHub.status, noHub.body.message]).toEqual([404, 'Warehouse was not found.']);
      expect([newAtNoHub.status, newAtNoHub.body.message]).toEqual([
        404,
        'Warehouse was not found.',
      ]);
      expect(await prisma.deliverySlot.count()).toBe(1);
    });

    it('checks one end of the window against the other as stored', async () => {
      const response = await patch(`${SLOTS}/${slot.id}`, { endMinute: 540 });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('A delivery window must end after it starts.');
    });

    it.each([
      ['a day named twice', { daysOfWeek: [1, 1] }],
      ['a capacity too big to store', { capacity: 3_000_000_000 }],
      ['a cutoff too big to store', { cutoffMinutes: 3_000_000_000 }],
      ['an order too big to store', { sortOrder: 3_000_000_000 }],
      ['no label at all', { labelEn: null }],
      ['days sent as null', { daysOfWeek: null }],
    ])('answers 400 for %s, on a new slot and on an edit', async (_case, wrong) => {
      const made = await post(SLOTS, { ...slotBody(), ...wrong });
      const edited = await patch(`${SLOTS}/${slot.id}`, wrong);

      expect([made.status, edited.status]).toEqual([400, 400]);
      expect(await stored()).toEqual(slot);
    });
  });

  it.each([UserRole.WAREHOUSE, UserRole.MARKETING, UserRole.SUPPORT, UserRole.CUSTOMER])(
    'is closed to %s',
    async (role) => {
      ({ headers } = await signedIn('delivery-other@barakahbazaar.com.bd', role));

      const answers = await Promise.all([
        patch(`${ZONES}/${CHATTOGRAM}`, { isDefault: true }),
        post(ZONES, { nameEn: 'X', feePoysha: 1 }),
        patch(`${SLOTS}/${NO_SUCH_ID}`, { capacity: 1 }),
      ]);

      expect(answers.map((answer) => answer.status)).toEqual([403, 403, 403]);
      expect(await defaults()).toEqual([REST]);
    },
  );

  it('is closed to a caller who is not signed in', async () => {
    headers = {};

    expect((await patch(`${ZONES}/${CHATTOGRAM}`, { isDefault: true })).status).toBe(401);
    expect(await defaults()).toEqual([REST]);
  });
});
