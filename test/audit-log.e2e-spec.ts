import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  AuthSettings,
  PrismaClient,
  ProductVariant,
  UserRole,
  Warehouse,
} from '../src/infra/prisma/prisma-client';
import { AuditLogEntryDto } from '../src/modules/admin/dto/audit-log.dto';
import { AuthSettingsViewDto } from '../src/modules/admin/dto/auth-settings.dto';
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
process.env.JWT_SECRET = 'e2e-audit-log-suite-signing-secret-737373';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.APP_PUBLIC_BASE_URL = 'http://localhost:3000';

const DEVICE = 'device-e2e-audit-log';
const PASSWORD = 'correct horse battery staple';
const AUDIT_LOG = '/api/v1/admin/audit-log';
const AUTH_SETTINGS = '/api/v1/admin/auth-settings';
const USERS = '/api/v1/admin/users';
const WAREHOUSES = '/api/v1/admin/inventory/warehouses';
const NO_SUCH_ID = '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f';
const SETTINGS_CHANGED =
  'The auth settings changed while you were editing. Reload them and try again.';

const itemsOf = ({ body }: request.Response): AuditLogEntryDto[] =>
  (body as { items: AuditLogEntryDto[] }).items;

describe('Audit log (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;
  let hub: Warehouse;
  let variant: ProductVariant;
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
    await setStaffMfaRequired(false);
    ({ hub, variant } = await seedStore(prisma));
    ({ id: userId, headers } = await signedIn('owner@barakahbazaar.com.bd', UserRole.SUPER_ADMIN));
  });

  const setStaffMfaRequired = (staffMfaRequired: boolean): Promise<AuthSettings> =>
    prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, staffMfaRequired },
      update: { staffMfaRequired, accessTokenMinutes: 30 },
    });

  const signedIn = async (email: string, role: UserRole) => {
    const user = await seedVerifiedUser(prisma, { email, password: PASSWORD, role });
    const { accessToken } = await loginAs(app, email, PASSWORD, DEVICE);
    return { id: user.id, headers: authHeaders(accessToken, DEVICE) };
  };

  const read = (query: Record<string, string | number> = {}): request.Test =>
    request(app.getHttpServer()).get(AUDIT_LOG).set(headers).query(query);

  const patch = (path: string, body: object): request.Test =>
    request(app.getHttpServer()).patch(path).set(headers).send(body);

  const setLowLevel = (): request.Test =>
    patch(`${WAREHOUSES}/${hub.id}/variants/${variant.id}/low-level`, { reorderLevel: 7 });

  it('is refused to a visitor', async () => {
    await expect(request(app.getHttpServer()).get(AUDIT_LOG)).resolves.toMatchObject({
      status: 401,
    });
  });

  it.each([UserRole.OPS, UserRole.SUPPORT, UserRole.MARKETING, UserRole.WAREHOUSE, 'CUSTOMER'])(
    'is refused to %s',
    async (role) => {
      const other = await signedIn('other@barakahbazaar.com.bd', role as UserRole);

      const response = await request(app.getHttpServer()).get(AUDIT_LOG).set(other.headers);

      expect(response.status).toBe(403);
    },
  );

  it('says who changed what, by name, with both sides of the change', async () => {
    expect((await patch(`${WAREHOUSES}/${hub.id}`, { nameEn: 'Mirpur Hub' })).status).toBe(200);

    const response = await read({ action: 'warehouse.updated' });

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({
      actorId: userId,
      actorName: 'owner@barakahbazaar.com.bd',
      actorRole: 'SUPER_ADMIN',
      action: 'warehouse.updated',
      entityType: 'Warehouse',
      entityId: hub.id,
      targetType: 'Warehouse',
      targetId: hub.id,
      targetLabel: 'Mirpur Hub',
      before: { nameEn: 'bKash Hub' },
      after: { nameEn: 'Mirpur Hub' },
    });
  });

  it('calls an actor by their name once they have one, at the role they held then', async () => {
    await setLowLevel();
    await prisma.user.update({
      where: { id: userId },
      data: { fullName: 'Rahim Uddin' },
    });

    const response = await read({ action: 'stock.low_level_changed' });

    expect(response.body.items).toEqual([
      expect.objectContaining({ actorName: 'Rahim Uddin', actorRole: 'SUPER_ADMIN' }),
    ]);
  });

  it('leads a stock change to its product, and filters by its action, record and hub', async () => {
    expect((await setLowLevel()).status).toBe(200);
    await patch(`${WAREHOUSES}/${hub.id}`, { nameEn: 'Mirpur Hub' });

    const stock = await read({ action: 'stock.low_level_changed' });
    const hubs = await read({ entityType: 'Warehouse' });
    const record = await read({ entityId: hub.id });

    expect(stock.body.items).toEqual([
      expect.objectContaining({
        targetType: 'Product',
        targetId: variant.productId,
        targetLabel: 'bKash Product, 1 kg',
        after: { warehouseId: hub.id, reorderLevel: 7 },
      }),
    ]);
    expect(itemsOf(hubs).map(({ action }) => action)).toEqual(['warehouse.updated']);
    expect(record.body).toEqual(hubs.body);
  });

  it('leads to a customer or a staff member by what the account is now', async () => {
    const target = await signedIn('mina@example.com', UserRole.CUSTOMER);
    const changeRole = (role: UserRole) => patch(`${USERS}/${target.id}/role`, { role });
    const kinds = async () =>
      itemsOf(await read({ entityId: target.id })).map(({ targetType, targetId }) => {
        expect(targetId).toBe(target.id);
        return targetType;
      });

    expect((await patch(`${USERS}/${target.id}/disable`, {})).status).toBe(200);
    expect(await kinds()).toEqual(['Customer']);
    expect((await changeRole(UserRole.OPS)).status).toBe(200);
    expect(await kinds()).toEqual(['User', 'User']);
    expect((await changeRole(UserRole.CUSTOMER)).status).toBe(200);
    expect(await kinds()).toEqual(['Customer', 'Customer', 'Customer']);
  });

  it('filters by who, and answers an empty page for someone who did nothing', async () => {
    await setLowLevel();
    const signIns = await prisma.adminAuditLog.count({ where: { actorId: userId } });

    const mine = await read({ actorId: userId });
    const theirs = await read({ actorId: NO_SUCH_ID });

    expect(mine.body.meta.totalItems).toBe(signIns);
    expect(theirs.status).toBe(200);
    expect(theirs.body).toMatchObject({ items: [], meta: { totalItems: 0 } });
  });

  it('starts a window at its first moment and stops before its last', async () => {
    await prisma.adminAuditLog.deleteMany();
    const at = ['2026-10-01T17:59:59.999Z', '2026-10-01T18:00:00.000Z', '2026-10-02T18:00:00.000Z'];
    await prisma.adminAuditLog.createMany({ data: at.map((createdAt) => row({ createdAt })) });

    const response = await read({
      from: '2026-10-02T00:00:00+06:00',
      until: '2026-10-03T00:00:00+06:00',
    });

    expect(itemsOf(response).map(({ createdAt }) => createdAt)).toEqual([
      '2026-10-01T18:00:00.000Z',
    ]);
  });

  it('shows every row once across the pages, even those of one moment', async () => {
    await prisma.adminAuditLog.deleteMany();
    const createdAt = '2026-10-01T18:00:00.000Z';
    await prisma.adminAuditLog.createMany({
      data: Array.from({ length: 45 }, () => row({ createdAt })),
    });

    const pages = [await read(), await read({ page: 2 }), await read({ page: 3 })];

    const ids = pages.flatMap((page) => itemsOf(page).map(({ id }) => id));
    expect(pages.map((page) => itemsOf(page).length)).toEqual([20, 20, 5]);
    expect(new Set(ids).size).toBe(45);
    expect(ids).toEqual([...ids].sort((a, b) => (a < b ? 1 : -1)));
  });

  it.each<Record<string, string>>([
    { actorId: 'rahim' },
    { action: 'product.exploded' },
    { entityType: 'Spaceship' },
    { from: '2026-W40' },
    { from: '2026-02-31T00:00:00.000Z' },
    { until: '2026-W40' },
    { until: '2026-02-31T00:00:00.000Z' },
  ])('answers 400, not 503, to %j', async (query) => {
    await expect(read(query)).resolves.toMatchObject({ status: 400 });
  });

  describe('a sign-in settings form someone else overtook', () => {
    const settings = async () => {
      const response = await request(app.getHttpServer()).get(AUTH_SETTINGS).set(headers);
      return response.body as AuthSettingsViewDto;
    };

    it('is refused, and leaves what they saved', async () => {
      const { updatedAt } = await settings();
      const first = await patch(AUTH_SETTINGS, {
        accessTokenMinutes: 45,
        expectedUpdatedAt: updatedAt,
      });

      const second = await patch(AUTH_SETTINGS, {
        accessTokenMinutes: 60,
        expectedUpdatedAt: updatedAt,
      });

      expect(first.status).toBe(200);
      expect(second.status).toBe(409);
      expect(second.body.message).toBe(SETTINGS_CHANGED);
      expect((await settings()).settings.accessTokenMinutes).toBe(45);
      expect(await prisma.adminAuditLog.count({ where: { action: 'auth.settings_updated' } })).toBe(
        1,
      );
    });

    it.each(['yesterday', '2026-02-31T00:00:00.000Z'])(
      'answers 400 when it cannot tell which one it is: %s',
      async (expectedUpdatedAt) => {
        const answer = await patch(AUTH_SETTINGS, { accessTokenMinutes: 45, expectedUpdatedAt });

        expect(answer.status).toBe(400);
        expect((await settings()).settings.accessTokenMinutes).not.toBe(45);
      },
    );
  });

  /** One row nobody's request wrote, for the tests that need an exact time. */
  const row = ({ createdAt }: { createdAt: string }) => ({
    actorId: userId,
    actorEmail: 'owner@barakahbazaar.com.bd',
    actorRole: UserRole.SUPER_ADMIN,
    action: 'product.updated',
    entityType: 'Product',
    entityId: NO_SUCH_ID,
    createdAt: new Date(createdAt),
  });
});
