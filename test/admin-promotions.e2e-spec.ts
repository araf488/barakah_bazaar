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

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-admin-promotions-suite-signing-secret-3p';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-admin-promotions';
const PASSWORD = 'correct horse battery staple';
const MISSING = '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c';
const ROUTE = '/api/v1/admin/promotions';

const DAY_MS = 24 * 60 * 60 * 1000;
const LONG_AGO = '2026-01-01T00:00:00.000Z';

const eid = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  code: 'eid25',
  nameEn: 'Eid 25%',
  type: 'PERCENTAGE',
  value: 25,
  maxDiscountPoysha: 20000,
  startsAt: '2026-12-20T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  ...overrides,
});

/**
 * Promo codes as the staff portal manages them: create, read one back for editing, edit it in
 * place, list newest first, and refuse contradictions with the message the form shows. Marketing
 * and super admins only.
 */
describe('Admin promotion routes (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let marketing: Record<string, string>;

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
        await prisma.$executeRawUnsafe('TRUNCATE TABLE "public"."promotions" CASCADE');
      }
      await app?.close();
      await prisma?.$disconnect();
    } finally {
      await suiteLock?.release();
    }
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "public"."promotions" CASCADE');
    const data = { staffMfaRequired: false };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });
    marketing = await signIn('marketing@barakahbazaar.com.bd', UserRole.MARKETING);
  });

  const create = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post(ROUTE).set(marketing).send(body);

  it('creates a code uppercased, reads it back, and edits it in place', async () => {
    const created = await create(eid());
    expect(created.status).toBe(201);
    const id = (created.body as { id: string }).id;

    const read = await request(app.getHttpServer()).get(`${ROUTE}/${id}`).set(marketing);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      code: 'EID25',
      value: 25,
      maxDiscountPoysha: 20000,
      minSubtotalPoysha: 0,
      usageLimit: null,
      isActive: true,
    });

    const edited = await request(app.getHttpServer())
      .patch(`${ROUTE}/${id}`)
      .set(marketing)
      .send(eid({ value: 30, isActive: false }));
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ id, value: 30, isActive: false });
  });

  it('lists newest first with the page it was asked for', async () => {
    await create(eid({ code: 'FIRST' }));
    await create(eid({ code: 'SECOND' }));

    const page = await request(app.getHttpServer())
      .get(`${ROUTE}?page=1&pageSize=1`)
      .set(marketing);

    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect((page.body as { items: { code: string }[] }).items.map((item) => item.code)).toEqual([
      'SECOND',
    ]);
  });

  it('shows visitors only the codes marked for everyone that they can use now', async () => {
    const running = {
      startsAt: new Date(Date.now() - DAY_MS).toISOString(),
      endsAt: new Date(Date.now() + DAY_MS).toISOString(),
      isPublic: true,
    };
    const added = await Promise.all([
      create(eid({ ...running, code: 'SHOWN', minSubtotalPoysha: 50000, usageLimit: 10 })),
      create(eid({ ...running, code: 'NOEND', endsAt: null })),
      create(eid({ ...running, code: 'PRIVATE', isPublic: undefined })),
      create(eid({ ...running, code: 'SWITCHEDOFF', isActive: false })),
      create(eid({ ...running, code: 'LATER', startsAt: running.endsAt, endsAt: null })),
      create(eid({ ...running, code: 'OVER', startsAt: LONG_AGO, endsAt: running.startsAt })),
    ]);
    expect(added.map((response) => response.status)).toEqual(Array(6).fill(201));

    const list = await request(app.getHttpServer()).get('/api/v1/promotions');

    expect(list.status).toBe(200);
    expect((list.body as { code: string }[]).map((item) => item.code)).toEqual(['SHOWN', 'NOEND']);
    expect((list.body as unknown[])[0]).toEqual({
      code: 'SHOWN',
      nameEn: 'Eid 25%',
      nameBn: null,
      type: 'PERCENTAGE',
      value: 25,
      minSubtotalPoysha: 50000,
      maxDiscountPoysha: 20000,
      endsAt: running.endsAt,
      perCustomerLimit: null,
    });
  });

  it('refuses a second code that differs only in case', async () => {
    await create(eid());

    const again = await create(eid({ code: 'EID25' }));

    expect(again.status).toBe(409);
    expect(again.body.message).toBe('That promo code already exists.');
  });

  it.each([
    [{ value: 150 }, 'A percentage discount must be between 1 and 100.'],
    [
      { type: 'FIXED_AMOUNT', value: 5000 },
      'A maximum discount only applies to a percentage promotion.',
    ],
    [{ endsAt: '2026-12-19T00:00:00.000Z' }, 'The end date must be after the start date.'],
  ])('refuses %j with the message the form shows', async (overrides, message) => {
    const refused = await create(eid(overrides));

    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe(message);
  });

  it('answers 404 for an unknown promotion and 400 for a malformed id', async () => {
    expect(
      (await request(app.getHttpServer()).get(`${ROUTE}/${MISSING}`).set(marketing)).status,
    ).toBe(404);
    expect(
      (await request(app.getHttpServer()).get(`${ROUTE}/not-a-uuid`).set(marketing)).status,
    ).toBe(400);
  });

  it('keeps operations staff and anonymous callers out', async () => {
    const ops = await signIn('ops@barakahbazaar.com.bd', UserRole.OPS);

    expect((await request(app.getHttpServer()).get(ROUTE).set(ops)).status).toBe(403);
    expect((await request(app.getHttpServer()).get(ROUTE)).status).toBe(401);
  });
});
