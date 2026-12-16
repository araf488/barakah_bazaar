import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaClient, UserRole } from '../src/infra/prisma/prisma-client';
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
import { clearStore } from './support/order-fixtures';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-admin-catalog-suite-signing-secret-3c';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-admin-catalog';
const PASSWORD = 'correct horse battery staple';
const MISSING = '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c';

/**
 * The catalog's staff read side through the real pipeline: drafts and switched-off products and
 * categories are listed (the public catalog hides them), the status filter and the SKU search run
 * against Postgres, and the roles match the write side.
 */
describe('Admin catalog read routes (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;

  const signIn = async (email: string, role: UserRole): Promise<Record<string, string>> => {
    await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const tokens = await loginAs(app, email, PASSWORD, DEVICE);
    return authHeaders(tokens.accessToken, DEVICE);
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
      }
      await app?.close();
      await prisma?.$disconnect();
    } finally {
      await suiteLock?.release();
    }
  });

  /** A live product, a draft, and a switched-off one in a switched-off category. */
  let live: { id: string };
  let draft: { id: string };

  beforeEach(async () => {
    await resetDatabase(prisma);
    await clearStore(prisma);
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    const dates = await prisma.category.create({
      data: { slug: 'e2e-dates', nameEn: 'Dates', nameBn: 'খেজুর' },
    });
    const old = await prisma.category.create({
      data: { slug: 'e2e-old', nameEn: 'Old shelf', nameBn: 'পুরনো তাক', isActive: false },
    });
    live = await prisma.product.create({
      data: {
        slug: 'e2e-ajwa',
        nameEn: 'Ajwa Dates',
        nameBn: 'আজওয়া খেজুর',
        categoryId: dates.id,
        publishedAt: new Date(Date.now() - 86_400_000),
        variants: {
          create: [
            {
              sku: 'E2E-AJWA-500',
              nameEn: '500g',
              nameBn: '৫০০ গ্রাম',
              pricePoysha: 125000n,
              unitLabel: '500g',
              isDefault: true,
            },
            {
              sku: 'E2E-AJWA-1KG',
              nameEn: '1kg',
              nameBn: '১ কেজি',
              pricePoysha: 240000n,
              unitLabel: '1kg',
              isActive: false,
            },
          ],
        },
      },
    });
    draft = await prisma.product.create({
      data: {
        slug: 'e2e-medjool',
        nameEn: 'Medjool Dates',
        nameBn: 'মেডজুল খেজুর',
        categoryId: dates.id,
      },
    });
    await prisma.product.create({
      data: {
        slug: 'e2e-retired',
        nameEn: 'Retired Dates',
        nameBn: 'বাদ খেজুর',
        categoryId: old.id,
        isActive: false,
      },
    });
  });

  const get = (path: string, headers?: Record<string, string>) => {
    const call = request(app.getHttpServer()).get(`/api/v1/admin/catalog/${path}`);
    return headers ? call.set(headers) : call;
  };
  const ids = (response: request.Response): string[] =>
    (response.body as { items: { slug: string }[] }).items
      .map((item) => item.slug)
      .sort((a, b) => a.localeCompare(b));

  describe('GET /admin/catalog/products', () => {
    it('lists drafts and switched-off products beside live ones', async () => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      const response = await get('products', marketing);

      expect(response.status).toBe(200);
      expect(ids(response)).toEqual(['e2e-ajwa', 'e2e-medjool', 'e2e-retired']);
    });

    it.each([
      ['PUBLISHED', ['e2e-ajwa']],
      ['DRAFT', ['e2e-medjool']],
      ['INACTIVE', ['e2e-retired']],
      ['SCHEDULED', []],
    ])('filters %s products', async (status, expected) => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      expect(ids(await get(`products?status=${status}`, marketing))).toEqual(expected);
    });

    it('finds a product by a variant SKU typed in lower case', async () => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      const response = await get('products?search=e2e-ajwa-1kg', marketing);

      expect(ids(response)).toEqual(['e2e-ajwa']);
      expect(response.body.items[0]).toMatchObject({
        status: 'PUBLISHED',
        variantCount: 1,
        fromPricePoysha: 125000,
      });
    });

    it('answers 400 to an unknown status', async () => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      expect((await get('products?status=LIVE', marketing)).status).toBe(400);
    });
  });

  describe('GET /admin/catalog/products/:id', () => {
    it('shows every variant, the switched-off one too, prices as numbers', async () => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      const response = await get(`products/${live.id}`, marketing);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        slug: 'e2e-ajwa',
        status: 'PUBLISHED',
        categoryNameEn: 'Dates',
      });
      expect(response.body.variants).toEqual([
        expect.objectContaining({
          sku: 'E2E-AJWA-500',
          pricePoysha: 125000,
          isDefault: true,
          isActive: true,
        }),
        expect.objectContaining({ sku: 'E2E-AJWA-1KG', pricePoysha: 240000, isActive: false }),
      ]);
    });

    it('shows a draft the public catalog would 404', async () => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      expect((await get(`products/${draft.id}`, marketing)).body).toMatchObject({
        status: 'DRAFT',
      });
      expect(
        (await request(app.getHttpServer()).get('/api/v1/catalog/products/e2e-medjool')).status,
      ).toBe(404);
    });

    it('answers 404 for a product that does not exist', async () => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      expect((await get(`products/${MISSING}`, marketing)).status).toBe(404);
    });
  });

  describe('GET /admin/catalog/categories', () => {
    it('lists switched-off categories with their product counts', async () => {
      const marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);

      const response = await get('categories', marketing);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ slug: 'e2e-dates', isActive: true, productCount: 2 }),
          expect.objectContaining({ slug: 'e2e-old', isActive: false, productCount: 1 }),
        ]),
      );
    });
  });

  describe('who may read', () => {
    it('answers 401 without a token, and 403 to operations and to a customer', async () => {
      expect((await get('products')).status).toBe(401);

      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);
      expect((await get('products', ops)).status).toBe(403);
      expect((await get('categories', ops)).status).toBe(403);

      const customer = await signIn('shopper@barakahbazaar.com.bd', UserRole.CUSTOMER);
      expect((await get(`products/${live.id}`, customer)).status).toBe(403);
    });

    it('lets a super admin read', async () => {
      const admin = await signIn('super@barakahbazaar.com.bd', UserRole.SUPER_ADMIN);

      expect((await get('products', admin)).status).toBe(200);
    });
  });
});
