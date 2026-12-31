import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaClient } from '../src/infra/prisma/prisma-client';
import {
  DATABASE_UNREACHABLE_MESSAGE,
  DatabaseSuiteLock,
  SEED_SCRYPT_PARAMETERS,
  TEST_DATABASE_URL,
  acquireDatabaseSuiteLock,
  applyMigrations,
  isTestDatabaseReachable,
  resetDatabase,
  testPrisma,
} from './support/auth-fixtures';
import { clearStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-catalog-listing-suite-signing-secret-9f';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

interface Listing {
  items: {
    slug: string;
    fromPricePoysha: number;
    fromCompareAtPricePoysha: number | null;
    topSavingPercent: number | null;
    inStock: boolean;
  }[];
  meta: { totalItems: number; totalPages: number; hasNextPage: boolean };
}

/** Every product goes live at the same moment, as an import does, so only the id breaks ties. */
const PUBLISHED_AT = new Date('2026-01-01T00:00:00.000Z');

interface Item {
  slug: string;
  categoryId: string;
  /** Poysha per size; a size marked off is not on sale. */
  sizes: { price: bigint; off?: boolean }[];
  isPerishable?: boolean;
}

/**
 * The public product list against a real Postgres: what the category and all-products pages
 * read. Prices order by the cheapest size on sale, a parent category includes its children, and
 * pages neither repeat nor lose a product.
 */
describe('Public product list (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;

  const addCategory = (slug: string, data: { parentId?: string; isActive?: boolean } = {}) =>
    prisma.category.create({ data: { slug, nameEn: slug, nameBn: slug, ...data } });

  const addProduct = ({ slug, categoryId, sizes, isPerishable = false }: Item) =>
    prisma.product.create({
      data: {
        slug,
        nameEn: slug,
        nameBn: slug,
        categoryId,
        isPerishable,
        publishedAt: PUBLISHED_AT,
        variants: {
          create: sizes.map(({ price, off }, index) => ({
            sku: `${slug}-${index}`,
            nameEn: 'size',
            nameBn: 'size',
            pricePoysha: price,
            unitLabel: 'each',
            isActive: !off,
          })),
        },
      },
    });

  const addHub = (code: string, isActive: boolean) =>
    prisma.warehouse.create({
      data: {
        code,
        nameEn: code,
        division: 'Dhaka',
        district: 'Dhaka',
        upazila: 'Savar',
        addressLine: 'House 1',
        isActive,
      },
    });

  /** Puts units on a hub's shelf, some of them promised to orders or past their expiry. */
  const stock = async (
    { id: warehouseId }: { id: string },
    sku: string,
    { onHand, reserved = 0, expired = 0 }: { onHand: number; reserved?: number; expired?: number },
  ) => {
    const { id: variantId } = await prisma.productVariant.findUniqueOrThrow({ where: { sku } });
    await prisma.inventory.create({
      data: { warehouseId, variantId, quantityOnHand: onHand, quantityReserved: reserved },
    });
    if (expired > 0) {
      await prisma.inventoryBatch.create({
        data: {
          warehouseId,
          variantId,
          quantity: expired,
          receivedAt: PUBLISHED_AT,
          expiresAt: PUBLISHED_AT,
        },
      });
    }
  };

  const list = async (query: string): Promise<Listing> => {
    const response = await request(app.getHttpServer()).get(`/api/v1/catalog/products?${query}`);
    expect(response.status).toBe(200);
    return response.body as Listing;
  };
  const slugs = (listing: Listing): string[] => listing.items.map((item) => item.slug);

  beforeAll(async () => {
    if (!(await isTestDatabaseReachable())) {
      throw new Error(DATABASE_UNREACHABLE_MESSAGE);
    }
    suiteLock = await acquireDatabaseSuiteLock();
    applyMigrations();
    prisma = testPrisma();
    await resetDatabase(prisma);
    await clearStore(prisma);

    const dairy = await addCategory('e2e-dairy');
    const doi = await addCategory('e2e-doi', { parentId: dairy.id });
    const mishti = await addCategory('e2e-mishti', { parentId: doi.id });
    const hidden = await addCategory('e2e-hidden', { parentId: dairy.id, isActive: false });
    const dates = await addCategory('e2e-dates');

    // Names run a, b, c, d against prices, so ordering by name instead is caught.
    await addProduct({ slug: 'a-ghee', categoryId: dairy.id, sizes: [{ price: 90000n }] });
    await addProduct({
      slug: 'b-doi',
      categoryId: doi.id,
      sizes: [{ price: 30000n }, { price: 15000n }],
      isPerishable: true,
    });
    await addProduct({
      slug: 'c-mishti',
      categoryId: mishti.id,
      // The cheapest size is not on sale, so this one costs 500 taka, not 1.
      sizes: [{ price: 100n, off: true }, { price: 50000n }],
      isPerishable: true,
    });
    await addProduct({ slug: 'd-ajwa', categoryId: dates.id, sizes: [{ price: 20000n }] });
    await addProduct({ slug: 'e-hidden', categoryId: hidden.id, sizes: [{ price: 99000n }] });
    await addProduct({
      slug: 'f-nothing-on-sale',
      categoryId: dates.id,
      sizes: [{ price: 10n, off: true }],
    });

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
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

  it('orders by the cheapest size on sale, both ways', async () => {
    const rising = await list('sort=price_asc');

    expect(rising.items.map((item) => [item.slug, item.fromPricePoysha])).toEqual([
      ['b-doi', 15000],
      ['d-ajwa', 20000],
      ['c-mishti', 50000],
      ['a-ghee', 90000],
      ['e-hidden', 99000],
    ]);
    expect(slugs(await list('sort=price_desc'))).toEqual(slugs(rising).reverse());
  });

  it('includes everything beneath a category, but not beneath a switched-off one', async () => {
    const dairy = await list('categorySlug=e2e-dairy&sort=name_asc');

    expect(slugs(dairy)).toEqual(['a-ghee', 'b-doi', 'c-mishti']);
    expect(dairy.meta.totalItems).toBe(3);
    expect(slugs(await list('categorySlug=e2e-doi&sort=name_asc'))).toEqual(['b-doi', 'c-mishti']);
    expect(slugs(await list('categorySlug=e2e-hidden'))).toEqual([]);
    expect(slugs(await list('categorySlug=e2e-unknown'))).toEqual([]);
  });

  it('combines category, freshness, price order and paging', async () => {
    const page = await list('categorySlug=e2e-dairy&perishableOnly=true&sort=price_desc&limit=1');

    expect(slugs(page)).toEqual(['c-mishti']);
    expect(page.meta).toMatchObject({ totalItems: 2, totalPages: 2, hasNextPage: true });
  });

  it.each(['newest', 'price_asc', 'price_desc', 'name_asc'])(
    'walks every product exactly once in pages of two, by %s',
    async (sort) => {
      const pages = await Promise.all(
        [1, 2, 3].map((page) => list(`sort=${sort}&limit=2&page=${page}`)),
      );

      const seen = pages.flatMap(slugs).sort((a, b) => a.localeCompare(b));
      expect(seen).toEqual(['a-ghee', 'b-doi', 'c-mishti', 'd-ajwa', 'e-hidden']);
      expect(pages.map((page) => page.meta.totalItems)).toEqual([5, 5, 5]);
    },
  );

  describe('search', () => {
    const search = (term: string, rest = '') => list(`search=${encodeURIComponent(term)}${rest}`);

    it('finds a product by part of its name, in either language', async () => {
      await prisma.product.update({ where: { slug: 'b-doi' }, data: { nameBn: 'মিষ্টি দই' } });

      expect(slugs(await search('মিষ'))).toEqual(['b-doi']);
      expect(slugs(await search('ajw'))).toEqual(['d-ajwa']);
      expect(slugs(await search('%%'))).toEqual([]);
    });

    it('filters, orders by price and pages what it found', async () => {
      await prisma.product.updateMany({ data: { brand: 'Barakah Farm' } });
      const cheapest = await search('Barakah Farm', '&sort=price_asc&limit=2');

      expect(slugs(cheapest)).toEqual(['b-doi', 'd-ajwa']);
      expect(cheapest.meta).toMatchObject({ totalItems: 5, totalPages: 3 });
      expect(slugs(await search('Barakah Farm', '&perishableOnly=true&sort=price_desc'))).toEqual([
        'c-mishti',
        'b-doi',
      ]);
      const pages = await Promise.all(
        [1, 2, 3].map((page) => search('Barakah Farm', `&sort=relevance&limit=2&page=${page}`)),
      );
      expect(new Set(pages.flatMap(slugs)).size).toBe(5);
    });
  });

  it('keeps to reduced products on the offers list, in every order and in a search', async () => {
    const reduce = (sku: string, compareAtPricePoysha: bigint) =>
      prisma.productVariant.update({ where: { sku }, data: { compareAtPricePoysha } });
    // Doi: its cheaper size is reduced. Ajwa: the "usual" price equals the price, so no offer.
    // Mishti: only the size that is off sale was reduced.
    await reduce('b-doi-1', 20000n);
    await reduce('d-ajwa-0', 20000n);
    await reduce('c-mishti-0', 900n);
    await reduce('a-ghee-0', 100000n);

    const offers = await list('onOffer=true&sort=price_asc');

    expect(
      offers.items.map((item) => [item.slug, item.fromCompareAtPricePoysha, item.topSavingPercent]),
    ).toEqual([
      ['b-doi', 20000, 25],
      ['a-ghee', 100000, 10],
    ]);
    expect(offers.meta.totalItems).toBe(2);
    expect(new Set(slugs(await list('onOffer=true&sort=newest')))).toEqual(
      new Set(['a-ghee', 'b-doi']),
    );
    expect(slugs(await list('onOffer=true&search=ghee'))).toEqual(['a-ghee']);
  });

  it('says what is sold out: nothing left, all promised, all expired, or an inactive hub', async () => {
    const open = await addHub('e2e-open', true);
    const closed = await addHub('e2e-closed', false);
    await stock(open, 'a-ghee-0', { onHand: 5 });
    await stock(open, 'b-doi-0', { onHand: 3, reserved: 3 });
    await stock(open, 'c-mishti-1', { onHand: 4, expired: 4 });
    await stock(closed, 'd-ajwa-0', { onHand: 9 });

    const all = await list('sort=name_asc');

    expect(all.items.map((item) => [item.slug, item.inStock])).toEqual([
      ['a-ghee', true],
      ['b-doi', false],
      ['c-mishti', false],
      ['d-ajwa', false],
      ['e-hidden', false],
    ]);
    const detail = await request(app.getHttpServer()).get('/api/v1/catalog/products/a-ghee');
    expect((detail.body as { variants: { inStock: boolean }[] }).variants[0]?.inStock).toBe(true);
  });

  it('tells anyone what delivery costs in each zone that is on', async () => {
    const names = ['e2e Dhaka', 'e2e Elsewhere', 'e2e Off'];
    await prisma.deliveryZone.createMany({
      data: [
        { nameEn: 'e2e Elsewhere', feePoysha: 12000n, sortOrder: 9999 },
        {
          nameEn: 'e2e Dhaka',
          nameBn: 'ঢাকা',
          feePoysha: 6000n,
          freeAbovePoysha: 150000n,
          sortOrder: 9998,
        },
        { nameEn: 'e2e Off', feePoysha: 1n, isActive: false },
      ],
    });

    try {
      const rates = await request(app.getHttpServer()).get('/api/v1/delivery/rates');

      expect(rates.status).toBe(200);
      const mine = (rates.body as { nameEn: string }[]).filter((rate) =>
        names.includes(rate.nameEn),
      );
      expect(mine).toEqual([
        { nameEn: 'e2e Dhaka', nameBn: 'ঢাকা', feePoysha: 6000, freeAbovePoysha: 150000 },
        { nameEn: 'e2e Elsewhere', nameBn: null, feePoysha: 12000, freeAbovePoysha: null },
      ]);
    } finally {
      await prisma.deliveryZone.deleteMany({ where: { nameEn: { in: names } } });
    }
  });

  it('answers an empty page past the end, and refuses an order it does not know', async () => {
    const past = await list('sort=price_asc&page=9');
    expect(past.items).toEqual([]);
    expect(past.meta.totalItems).toBe(5);

    const unknown = await request(app.getHttpServer()).get(
      '/api/v1/catalog/products?sort=cheapest',
    );
    expect(unknown.status).toBe(400);
  });
});
