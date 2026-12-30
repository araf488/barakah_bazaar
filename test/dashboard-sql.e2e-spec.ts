import {
  OrderStatus,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  PaymentTransactionStatus,
  Prisma,
  PrismaClient,
} from '../src/infra/prisma/prisma-client';
import {
  countedOrder,
  dhakaBucket,
  refundedPoysha,
  within,
} from '../src/modules/dashboard/dashboard.sql';
import { bucketKeys, resolvePeriod } from '../src/modules/dashboard/period';
import {
  DATABASE_UNREACHABLE_MESSAGE,
  DatabaseSuiteLock,
  acquireDatabaseSuiteLock,
  applyMigrations,
  isTestDatabaseReachable,
  resetDatabase,
  seedVerifiedUser,
  testPrisma,
} from './support/auth-fixtures';
import { clearStore, seedStore } from './support/order-fixtures';

const PLACED_AT = Prisma.sql`o.placed_at`;
const ORDER_TOTAL = 25_000n;

interface SeedOrder {
  placedAt?: string;
  status?: OrderStatus;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
}

/**
 * The shared dashboard fragments against a real Postgres: only the database can prove which Dhaka
 * day a UTC timestamp falls on, and which orders count as sales.
 */
describe('Dashboard SQL fragments (end to end)', () => {
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let userId: string;
  let warehouseId: string;
  let orderCount = 0;

  beforeAll(async () => {
    if (!(await isTestDatabaseReachable())) {
      throw new Error(DATABASE_UNREACHABLE_MESSAGE);
    }
    suiteLock = await acquireDatabaseSuiteLock();
    applyMigrations();
    prisma = testPrisma();
  }, 120_000);

  afterAll(async () => {
    try {
      if (prisma) {
        await resetDatabase(prisma);
        await clearStore(prisma);
      }
      await prisma?.$disconnect();
    } finally {
      await suiteLock?.release();
    }
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await clearStore(prisma);
    ({
      hub: { id: warehouseId },
    } = await seedStore(prisma));
    ({ id: userId } = await seedVerifiedUser(prisma, {
      email: 'dashboard-sql@barakahbazaar.com.bd',
      password: 'correct horse battery staple',
    }));
  });

  const seedOrder = async (overrides: SeedOrder = {}): Promise<string> => {
    orderCount += 1;
    const { placedAt = '2026-12-28T02:00:00.000Z', ...rest } = overrides;
    const order = await prisma.order.create({
      data: {
        orderNumber: `BB-DASH-${orderCount}`,
        userId,
        warehouseId,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        recipientName: 'Rahim',
        phone: '+8801712345678',
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 12',
        subtotalPoysha: ORDER_TOTAL,
        totalPoysha: ORDER_TOTAL,
        placedAt: new Date(placedAt),
        ...rest,
      },
    });
    return order.id;
  };

  const countedIds = async (): Promise<string[]> => {
    const rows = await prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT o.id::text AS id FROM orders o WHERE ${countedOrder()}`,
    );
    return rows.map((row) => row.id);
  };

  describe('dhakaBucket', () => {
    it('puts an order placed just after Dhaka midnight on its Dhaka day', async () => {
      await seedOrder({ placedAt: '2026-12-27T17:59:59.999Z' });
      await seedOrder({ placedAt: '2026-12-27T18:00:00.000Z' });
      await seedOrder({ placedAt: '2026-12-27T23:59:00.000Z' });

      const day = dhakaBucket(PLACED_AT, 'day');
      const rows = await prisma.$queryRaw<{ day: string; orders: number }[]>(
        Prisma.sql`SELECT ${day} AS day, count(*)::int AS orders
          FROM orders o GROUP BY ${day} ORDER BY ${day}`,
      );

      expect(rows).toEqual([
        { day: '2026-12-27', orders: 1 },
        { day: '2026-12-28', orders: 2 },
      ]);
    });

    it.each([
      ['today', ['01', '08']],
      ['7d', ['2026-12-28']],
    ] as const)('returns only keys bucketKeys lists for %s', async (range, expected) => {
      const period = resolvePeriod(range, new Date('2026-12-28T02:30:00.000Z'));
      await seedOrder({ placedAt: '2026-12-27T19:15:00.000Z' });
      await seedOrder({ placedAt: '2026-12-28T02:00:00.000Z' });

      const bucket = dhakaBucket(PLACED_AT, period.bucket);
      const rows = await prisma.$queryRaw<{ key: string }[]>(
        Prisma.sql`SELECT ${bucket} AS key FROM orders o
          WHERE ${within(PLACED_AT, period.from, period.to)}
          GROUP BY ${bucket} ORDER BY ${bucket}`,
      );
      const keys = rows.map((row) => row.key);

      expect(keys).toEqual(expected);
      expect(bucketKeys(period)).toEqual(expect.arrayContaining(keys));
    });
  });

  describe('within', () => {
    it('takes the first instant and not the last, whatever zone the connection is in', async () => {
      const first = await seedOrder({ placedAt: '2026-12-27T18:00:00.000Z' });
      await seedOrder({ placedAt: '2026-12-27T17:59:59.999Z' });
      await seedOrder({ placedAt: '2026-12-28T02:00:00.000Z' });
      const { from, to } = resolvePeriod('today', new Date('2026-12-28T02:00:00.000Z'));

      const rows = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe("SET LOCAL TIME ZONE 'America/New_York'");
        return await tx.$queryRaw<{ id: string; day: string }[]>(
          Prisma.sql`SELECT o.id::text AS id, ${dhakaBucket(PLACED_AT, 'day')} AS day
            FROM orders o WHERE ${within(PLACED_AT, from, to)}`,
        );
      });

      expect(rows).toEqual([{ id: first, day: '2026-12-28' }]);
    });
  });

  describe('countedOrder', () => {
    it.each<[string, SeedOrder]>([
      ['cash on delivery, just placed', {}],
      ['cash on delivery, delivered and paid', { status: 'DELIVERED', paymentStatus: 'PAID' }],
      ['bKash, paid', { paymentMethod: 'BKASH', paymentStatus: 'PAID' }],
      ['SSLCommerz, paid', { paymentMethod: 'SSLCOMMERZ', paymentStatus: 'PAID' }],
    ])('counts %s', async (_name, overrides) => {
      const id = await seedOrder(overrides);

      await expect(countedIds()).resolves.toEqual([id]);
    });

    it.each<[string, SeedOrder]>([
      ['a cancelled order', { status: 'CANCELLED' }],
      ['a refunded order', { status: 'REFUNDED' }],
      ['a full staff refund', { status: 'DELIVERED', paymentStatus: 'REFUNDED' }],
      ['bKash not paid yet', { paymentMethod: 'BKASH', paymentStatus: 'PENDING' }],
      ['bKash that failed', { paymentMethod: 'BKASH', paymentStatus: 'FAILED' }],
      ['SSLCommerz not paid yet', { paymentMethod: 'SSLCOMMERZ', paymentStatus: 'PENDING' }],
      ['SSLCommerz that failed', { paymentMethod: 'SSLCOMMERZ', paymentStatus: 'FAILED' }],
    ])('leaves out %s', async (_name, overrides) => {
      await seedOrder(overrides);

      await expect(countedIds()).resolves.toEqual([]);
    });
  });

  describe('refundedPoysha', () => {
    const refundedOf = async (id: string): Promise<bigint> => {
      const [row] = await prisma.$queryRaw<{ refunded: bigint }[]>(
        Prisma.sql`SELECT ${refundedPoysha()} AS refunded FROM orders o WHERE o.id = ${id}::uuid`,
      );
      return row.refunded;
    };

    it('is zero for an order with no payments', async () => {
      expect(await refundedOf(await seedOrder())).toBe(0n);
    });

    it('adds up money given back, not charges, unfinished refunds or other orders', async () => {
      const id = await seedOrder({ paymentStatus: 'PAID' });
      const other = await seedOrder({ paymentStatus: 'PAID' });
      const row = (
        orderId: string,
        direction: PaymentDirection,
        status: PaymentTransactionStatus,
        amountPoysha: bigint,
      ) => ({
        orderId,
        method: PaymentMethod.CASH_ON_DELIVERY,
        direction,
        status,
        amountPoysha,
        capturedAt: status === 'CAPTURED' ? new Date() : null,
      });
      await prisma.paymentTransaction.createMany({
        data: [
          row(id, 'CHARGE', 'CAPTURED', 25_000n),
          row(id, 'REFUND', 'CAPTURED', 4_000n),
          row(id, 'REFUND', 'CAPTURED', 6_000n),
          row(id, 'REFUND', 'PENDING', 1_000n),
          row(other, 'REFUND', 'CAPTURED', 9_000n),
        ],
      });

      expect(await refundedOf(id)).toBe(10_000n);
    });
  });
});
