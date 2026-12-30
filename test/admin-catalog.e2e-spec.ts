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
// Made-up settings: the delete tests below answer in R2's place.
process.env.STORAGE_PROVIDER = 'r2';
process.env.R2_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
process.env.R2_BUCKET = 'e2e-pictures';
process.env.R2_ACCESS_KEY_ID = 'e2e-key-id';
process.env.R2_SECRET_ACCESS_KEY = 'e2e-key-value';
process.env.R2_PUBLIC_BASE_URL = 'https://images.example.test';

const DEVICE = 'device-e2e-admin-catalog';
const PASSWORD = 'correct horse battery staple';
const MISSING = '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c';

/**
 * The catalog's staff read side through the real pipeline: drafts and switched-off products and
 * categories are listed (the public catalog hides them), the status filter and the SKU search run
 * against Postgres, and the roles match the write side.
 */
describe('Admin catalog routes (end to end)', () => {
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

  describe('DELETE /admin/catalog/images/:id', () => {
    let r2: jest.SpyInstance;

    beforeEach(() => {
      r2 = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    });

    afterEach(() => r2.mockRestore());

    const addPicture = (productId: string, url: string, isPrimary = false) =>
      prisma.productImage.create({ data: { productId, url, isPrimary } });
    const storedUrl = (productId: string) =>
      `https://images.example.test/products/${productId}/abc.webp`;
    const remove = (id: string, headers?: Record<string, string>) => {
      const call = request(app.getHttpServer()).delete(`/api/v1/admin/catalog/images/${id}`);
      return headers ? call.set(headers) : call;
    };
    const urlsLeft = async (productId: string): Promise<[string, boolean][]> =>
      (await prisma.productImage.findMany({ where: { productId } })).map((row) => [
        row.url,
        row.isPrimary,
      ]);

    it('deletes the file from storage and the picture, and promotes the next one', async () => {
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);
      const picture = await addPicture(live.id, storedUrl(live.id), true);
      await addPicture(live.id, '/images/products/other.webp');

      expect((await remove(picture.id, marketing)).status).toBe(204);

      expect(r2).toHaveBeenCalledTimes(1);
      const [address, init] = r2.mock.calls[0] as [string, RequestInit];
      expect(address.split('?')[0]).toBe(
        'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com' +
          `/e2e-pictures/products/${live.id}/abc.webp`,
      );
      expect(init.method).toBe('DELETE');
      expect(await urlsLeft(live.id)).toEqual([['/images/products/other.webp', true]]);
    });

    it('answers 502 and keeps the picture when storage refuses, and a second try works', async () => {
      r2.mockResolvedValueOnce(new Response(null, { status: 403 }));
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);
      const picture = await addPicture(live.id, storedUrl(live.id), true);

      const refused = await remove(picture.id, marketing);

      expect(refused.status).toBe(502);
      expect((refused.body as { message: string }).message).toBe(
        'The picture file could not be deleted, so the picture is still in the shop. Please try again.',
      );
      expect(await urlsLeft(live.id)).toHaveLength(1);
      expect((await remove(picture.id, marketing)).status).toBe(204);
      expect(await urlsLeft(live.id)).toEqual([]);
    });

    it('keeps a file that a category still shows', async () => {
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);
      const picture = await addPicture(live.id, storedUrl(live.id));
      await prisma.category.update({
        where: { slug: 'e2e-dates' },
        data: { imageUrl: storedUrl(live.id) },
      });

      expect((await remove(picture.id, marketing)).status).toBe(204);

      expect(r2).not.toHaveBeenCalled();
      expect(await urlsLeft(live.id)).toEqual([]);
    });

    it('answers 401 without a token, 403 to operations and 404 for no such picture', async () => {
      const picture = await addPicture(live.id, storedUrl(live.id));
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);

      expect((await remove(picture.id)).status).toBe(401);
      expect((await remove(picture.id, ops)).status).toBe(403);
      expect((await remove(MISSING, marketing)).status).toBe(404);
      expect(r2).not.toHaveBeenCalled();
      expect(await urlsLeft(live.id)).toHaveLength(1);
    });
  });

  describe('/admin/catalog/categories/:id/image', () => {
    let r2: jest.SpyInstance;
    let id: string;

    beforeEach(async () => {
      r2 = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
      ({ id } = await prisma.category.findUniqueOrThrow({ where: { slug: 'e2e-dates' } }));
    });

    afterEach(() => r2.mockRestore());

    const path = (categoryId: string) => `/api/v1/admin/catalog/categories/${categoryId}/image`;
    const publicUrl = (name: string) => `https://images.example.test/categories/${id}/${name}`;
    const server = () => request(app.getHttpServer());
    const put = (headers: Record<string, string>, objectPath: string, categoryId = id) =>
      server().put(path(categoryId)).set(headers).send({ objectPath });
    const shown = async () => (await prisma.category.findUniqueOrThrow({ where: { id } })).imageUrl;
    const show = (imageUrl: string) =>
      prisma.category.update({ where: { id }, data: { imageUrl } });
    const deletedFiles = () =>
      (r2.mock.calls as [string, RequestInit][]).map(([address, init]) => [
        init.method,
        new URL(address).pathname,
      ]);

    it('gives an upload address, then shows the uploaded picture and records it', async () => {
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);

      const ticket = await server()
        .post(`${path(id)}/upload-url`)
        .set(marketing)
        .send({ fileName: 'dates.webp', contentType: 'image/webp' });

      expect(ticket.status).toBe(200);
      const { signedUrl, objectPath } = ticket.body as Record<string, string>;
      expect(objectPath).toMatch(new RegExp(`^categories/${id}/[0-9a-f-]{36}\\.webp$`));
      expect(new URL(signedUrl).pathname).toBe(`/e2e-pictures/${objectPath}`);

      const saved = await put(marketing, objectPath);

      expect(saved.status).toBe(200);
      expect(await shown()).toBe(`https://images.example.test/${objectPath}`);
      expect(r2).not.toHaveBeenCalled();
      const [entry] = await prisma.adminAuditLog.findMany({ where: { entityId: id } });
      expect(entry.action).toBe('category.updated');
      expect(entry.before).toMatchObject({ imageUrl: null });
      expect(entry.after).toMatchObject({ imageUrl: `https://images.example.test/${objectPath}` });
    });

    it('deletes the old file on a replacement, and the last one on removal', async () => {
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);
      await show(publicUrl('old.webp'));

      expect((await put(marketing, `categories/${id}/new.webp`)).status).toBe(200);
      expect(await shown()).toBe(publicUrl('new.webp'));
      expect((await server().delete(path(id)).set(marketing)).status).toBe(200);

      expect(await shown()).toBeNull();
      expect(deletedFiles()).toEqual([
        ['DELETE', `/e2e-pictures/categories/${id}/old.webp`],
        ['DELETE', `/e2e-pictures/categories/${id}/new.webp`],
      ]);
    });

    it('keeps a file that another category still shows', async () => {
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);
      await show(publicUrl('shared.webp'));
      await prisma.category.update({
        where: { slug: 'e2e-old' },
        data: { imageUrl: publicUrl('shared.webp') },
      });

      expect((await server().delete(path(id)).set(marketing)).status).toBe(200);

      expect(await shown()).toBeNull();
      expect(r2).not.toHaveBeenCalled();
    });

    it('answers 502 and keeps the picture when storage refuses, and a second try works', async () => {
      r2.mockResolvedValueOnce(new Response(null, { status: 403 }));
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);
      await show(publicUrl('old.webp'));

      expect((await server().delete(path(id)).set(marketing)).status).toBe(502);
      expect(await shown()).toBe(publicUrl('old.webp'));
      expect((await server().delete(path(id)).set(marketing)).status).toBe(200);
      expect(await shown()).toBeNull();
    });

    it("answers 400 to another folder's file, an empty path and a pasted link", async () => {
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);

      expect((await put(marketing, `products/${live.id}/a.webp`)).status).toBe(400);
      expect((await put(marketing, '')).status).toBe(400);
      const pasted = await server()
        .patch(`/api/v1/admin/catalog/categories/${id}`)
        .set(marketing)
        .send({ imageUrl: 'https://elsewhere.test/a.webp' });
      expect(pasted.status).toBe(400);
      expect(await shown()).toBeNull();
    });

    it('answers 401 without a token, 403 to operations and 404 for no such category', async () => {
      const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);
      const marketing = await signIn('images@barakahbazaar.com.bd', UserRole.MARKETING);
      const upload = { fileName: 'a.webp', contentType: 'image/webp' };
      const statuses = async (categoryId: string, headers: Record<string, string>) => [
        (
          await server()
            .post(`${path(categoryId)}/upload-url`)
            .set(headers)
            .send(upload)
        ).status,
        (await put(headers, `categories/${categoryId}/a.webp`, categoryId)).status,
        (await server().delete(path(categoryId)).set(headers)).status,
      ];

      expect(await statuses(id, {})).toEqual([401, 401, 401]);
      expect(await statuses(id, ops)).toEqual([403, 403, 403]);
      expect(await statuses(MISSING, marketing)).toEqual([404, 404, 404]);
      expect(r2).not.toHaveBeenCalled();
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
