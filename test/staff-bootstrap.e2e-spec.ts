import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { PrismaClient, UserRole } from '../src/infra/prisma/prisma-client';
import { AuthConstants } from '../src/modules/auth/auth.constants';
import { StaffBootstrapService } from '../src/modules/admin/staff-bootstrap.service';
import {
  DATABASE_UNREACHABLE_MESSAGE,
  DatabaseSuiteLock,
  SEED_SCRYPT_PARAMETERS,
  TEST_DATABASE_URL,
  acquireDatabaseSuiteLock,
  applyMigrations,
  isTestDatabaseReachable,
  resetDatabase,
  seedVerifiedUser,
  testPrisma,
} from './support/auth-fixtures';

const OWNER_EMAIL = 'owner@barakahstore.org';
const BOOTSTRAP_TOKEN = 'e2e-operator-bootstrap-token-0123456789-abcdef';

// Same module-scope environment as the other e2e suites: ConfigModule validates it when
// app.module.ts is imported. The bootstrap keys are set here so the REAL start-up hook runs.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SWAGGER_ENABLED = 'false';
process.env.QUEUE_ENABLED = 'false';
process.env.GEOCODING_PROVIDER = 'noop';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'e2e-staff-bootstrap-suite-signing-secret-32';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SCRYPT_COST_LOG2 = String(SEED_SCRYPT_PARAMETERS.costLog2);
process.env.SCRYPT_BLOCK_SIZE = String(SEED_SCRYPT_PARAMETERS.blockSize);
process.env.SCRYPT_PARALLELISM = String(SEED_SCRYPT_PARAMETERS.parallelism);
process.env.SESSION_CACHE_ENABLED = 'false';
process.env.AUTH_SETTINGS_CACHE_SECONDS = '0';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.AUTH_ACCOUNT_RATE_LIMIT = '1000';
process.env.WRITE_RATE_LIMIT = '1000';
process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL = 'Owner@BarakahStore.org';
process.env.BOOTSTRAP_SUPER_ADMIN_TOKEN = BOOTSTRAP_TOKEN;

const DEVICE = 'device-e2e-staff-bootstrap';
// eslint-disable-next-line sonarjs/no-hardcoded-passwords -- fixture value that passes PasswordPolicy, not a credential to anything real
const PASSWORD = 'Kiwi9!Lagoon$47';
const ACCEPT_INVITATION = '/api/v1/staff/invitations/accept';
const LOGIN = '/api/v1/auth/login';
const INVITATION_NOT_VALID = 'This invitation link is not valid. Ask for a new one.';
const TOKEN_HASH = createHash('sha256').update(BOOTSTRAP_TOKEN).digest('hex');

/**
 * Recovering a deployment with no staff member able to sign in: start-up opens a SUPER_ADMIN
 * invitation for BOOTSTRAP_SUPER_ADMIN_EMAIL whose token is BOOTSTRAP_SUPER_ADMIN_TOKEN, and the
 * operator takes it up through the ordinary accept endpoint.
 */
describe('First SUPER_ADMIN bootstrap (end to end)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let suiteLock: DatabaseSuiteLock | undefined;

  const accept = (token: string) =>
    request(app.getHttpServer())
      .post(ACCEPT_INVITATION)
      .send({ token, password: PASSWORD, fullName: 'Shop Owner' });

  beforeAll(async () => {
    if (!(await isTestDatabaseReachable())) {
      throw new Error(DATABASE_UNREACHABLE_MESSAGE);
    }
    suiteLock = await acquireDatabaseSuiteLock();
    applyMigrations();
    prisma = testPrisma();
    // Emptied BEFORE the app starts, so what the first test sees is the start-up hook's work.
    await resetDatabase(prisma);
    const data = { staffMfaRequired: true };
    await prisma.authSettings.upsert({
      where: { id: AuthConstants.AuthSettingsRowId },
      create: { id: AuthConstants.AuthSettingsRowId, ...data },
      update: data,
    });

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
      }
      await app?.close();
      await prisma?.$disconnect();
    } finally {
      await suiteLock?.release();
    }
  });

  it('opens the invitation at start-up and the operator takes it up as a SUPER_ADMIN who must enrol MFA', async () => {
    const opened = await prisma.staffInvitation.findMany();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({
      email: OWNER_EMAIL,
      role: 'SUPER_ADMIN',
      status: 'PENDING',
      invitedBy: null,
      tokenHash: TOKEN_HASH,
    });
    // No staff actor exists yet, so opening it writes no audit row.
    expect(await prisma.adminAuditLog.count()).toBe(0);

    const accepted = await accept(BOOTSTRAP_TOKEN);
    expect(accepted.status).toBe(200);
    expect(accepted.body).toStrictEqual({ accepted: true });

    const owner = await prisma.user.findUniqueOrThrow({ where: { email: OWNER_EMAIL } });
    expect(owner.role).toBe('SUPER_ADMIN');
    expect(owner.emailVerifiedAt).not.toBeNull();

    const audit = await prisma.adminAuditLog.findMany({
      where: { action: 'staff.invitation_accepted' },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0].actorId).toBe(owner.id);
    expect(audit[0].before).toMatchObject({ invitedBy: null, role: 'SUPER_ADMIN' });

    const login = await request(app.getHttpServer())
      .post(LOGIN)
      .set('x-device-id', DEVICE)
      .send({ email: OWNER_EMAIL, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.kind).toBe('enrolment');

    // The token is spent: the same link cannot make a second account.
    const replay = await accept(BOOTSTRAP_TOKEN);
    expect(replay.status).toBe(404);
    expect(replay.body.message).toBe(INVITATION_NOT_VALID);
  });

  it('a restart with the keys still set opens nothing once the account exists', async () => {
    await app.get(StaffBootstrapService).ensureBootstrapInvitation();

    expect(await prisma.staffInvitation.count()).toBe(1);
    expect(await prisma.staffInvitation.count({ where: { status: 'PENDING' } })).toBe(0);
  });

  it('a restart while the invitation is still open leaves it as it is', async () => {
    await resetDatabase(prisma);
    const service = app.get(StaffBootstrapService);
    await service.ensureBootstrapInvitation();
    const first = await prisma.staffInvitation.findFirstOrThrow();

    await service.ensureBootstrapInvitation();

    const rows = await prisma.staffInvitation.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(first.id);
    expect(rows[0].expiresAt).toEqual(first.expiresAt);
  });

  it('does not replace an open invitation a staff member sent to the same address', async () => {
    await resetDatabase(prisma);
    const admin = await seedVerifiedUser(prisma, {
      email: 'root@barakahstore.org',
      password: PASSWORD,
      role: UserRole.SUPER_ADMIN,
    });
    await prisma.staffInvitation.create({
      data: {
        email: OWNER_EMAIL,
        role: UserRole.OPS,
        tokenHash: 'f'.repeat(64),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        invitedBy: admin.id,
      },
    });

    await app.get(StaffBootstrapService).ensureBootstrapInvitation();

    const rows = await prisma.staffInvitation.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: 'OPS', invitedBy: admin.id });
    expect((await accept(BOOTSTRAP_TOKEN)).status).toBe(404);
  });
});
