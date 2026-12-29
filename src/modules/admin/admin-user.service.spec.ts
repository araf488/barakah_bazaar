import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { AppConfigService } from '../../config';
import { User, UserRole } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { userFixture } from '../../../test/support/user-fixtures';
import { AuthRepository } from '../auth/auth.repository';
import { AuthService } from '../auth/auth.service';
import { PasswordHasher } from '../auth/crypto/password-hasher';
import { PasswordResetService } from '../auth/password-reset/password-reset.service';
import {
  AccountChangeResult,
  AccountDecision,
  AdminUserRepository,
  DecideAccountChange,
} from './admin-user.repository';
import { AdminUserService } from './admin-user.service';
import { CustomerAccountDependencies } from './customer-account.dependencies';
import { AdminUserQueryDto, CreateCustomerDto } from './dto/admin-user.dto';

const actor: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-1',
  email: 'boss@barakahbazaar.com.bd',
  role: UserRole.SUPER_ADMIN,
};

const support: AuthenticatedUser = { ...actor, userId: 'user-3', role: UserRole.SUPPORT };

const listQuery = (): AdminUserQueryDto => new AdminUserQueryDto();

const target = (overrides = {}) =>
  userFixture({ id: 'user-2', role: UserRole.CUSTOMER, ...overrides });

describe('AdminUserService', () => {
  let repository: Record<string, jest.Mock>;
  let authService: { resolveActiveUserId: jest.Mock };
  let hasher: { hash: jest.Mock };
  let passwordReset: { request: jest.Mock };
  let users: { findByEmail: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: AdminUserService;
  /** The account as it is once locked, `null` when there is none. */
  let locked: User | null;
  let otherSuperAdmins: number;
  /** What the service decided about it. */
  let decision: AccountDecision | undefined;
  let emailProvider: string;

  /** What the real repository answers for a decision, without a database. */
  const resultOf = (decided: AccountDecision, before: User): AccountChangeResult => {
    switch (decided.kind) {
      case 'refuse':
        return { kind: 'refused', refusal: decided.refusal };
      case 'keep':
        return { kind: 'unchanged', user: before };
      default:
        return { kind: 'changed', user: { ...before, ...(decided.data as Partial<User>) } };
    }
  };

  const written = (): Extract<AccountDecision, { kind: 'write' }> => {
    if (decision?.kind !== 'write') {
      throw new Error(`expected a write, got ${decision?.kind}`);
    }
    return decision;
  };

  /** The audit row of the last write, had it ended four sessions. */
  const auditOfWrite = () => written().audit({ ...target(), ...(locked ?? {}) }, 4);

  beforeEach(() => {
    locked = target();
    otherSuperAdmins = 1;
    decision = undefined;
    emailProvider = 'smtp';
    repository = {
      findPage: jest.fn().mockResolvedValue({ items: [userFixture()], total: 1 }),
      findById: jest.fn().mockResolvedValue(target()),
      findLastSeen: jest.fn().mockResolvedValue(undefined),
      findRecentOrders: jest.fn().mockResolvedValue([]),
      changeAccount: jest.fn((_id: string, decide: DecideAccountChange) => {
        if (locked === null) {
          return Promise.resolve(undefined);
        }
        decision = decide(locked, otherSuperAdmins);
        return Promise.resolve(resultOf(decision, locked));
      }),
      createCustomerAudited: jest.fn(),
    };
    hasher = { hash: jest.fn().mockResolvedValue(SECRET_HASH) };
    passwordReset = { request: jest.fn().mockResolvedValue({ ok: true, data: undefined }) };
    users = { findByEmail: jest.fn().mockResolvedValue(undefined) };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    service = new AdminUserService(
      repository as unknown as AdminUserRepository,
      authService as unknown as AuthService,
      new CustomerAccountDependencies(
        users as unknown as AuthRepository,
        hasher as unknown as PasswordHasher,
        passwordReset as unknown as PasswordResetService,
      ),
      { get: () => emailProvider } as unknown as AppConfigService,
      logger,
    );
  });

  const SECRET_HASH = 'scrypt$secret-hash';
  const SECRET_TOTP = 'enc.secret.value';
  const ALLOWLISTED_KEYS = [
    'createdAt',
    'email',
    'fullName',
    'id',
    'isActive',
    'lastSeenAt',
    'phone',
    'role',
  ];
  const withSecrets = () => target({ passwordHash: SECRET_HASH, totpSecretEncrypted: SECRET_TOTP });
  const sorted = (keys: string[]) => [...keys].sort((a, b) => a.localeCompare(b));

  const expectNoCredentialsInAudit = () => {
    const audit = auditOfWrite();
    const serialised = JSON.stringify(audit);

    expect(serialised).not.toContain(SECRET_HASH);
    expect(serialised).not.toContain(SECRET_TOTP);
    expect(sorted(Object.keys(audit.before as object))).toEqual(ALLOWLISTED_KEYS);
    expect(sorted(Object.keys(audit.after as object))).toEqual(
      sorted([...ALLOWLISTED_KEYS, 'sessionsEnded']),
    );
  };

  describe('listUsers', () => {
    const asking = (overrides: Partial<AdminUserQueryDto>) => Object.assign(listQuery(), overrides);

    it('returns the mapped page including staff-only fields', async () => {
      const result = await service.listUsers(actor, listQuery());

      expect(result.ok && result.data.items[0]).toEqual(
        expect.objectContaining({ isActive: true, lastSeenAt: expect.any(Date) }),
      );
    });

    it.each([undefined, 'customer', 'staff'] as const)(
      'gives a super admin the group they asked for: %s',
      async (group) => {
        const query = asking({ group });

        await service.listUsers(actor, query);

        expect(repository.findPage).toHaveBeenCalledWith(query, group);
      },
    );

    it.each([{}, { group: 'customer' }, { role: UserRole.CUSTOMER }] as const)(
      'holds SUPPORT to customers when it asks for %j',
      async (overrides) => {
        const query = asking(overrides);

        const result = await service.listUsers(support, query);

        expect(result.ok).toBe(true);
        expect(repository.findPage).toHaveBeenCalledWith(query, 'customer');
      },
    );

    it.each([{ group: 'staff' }, { role: UserRole.OPS }] as const)(
      'refuses SUPPORT asking for %j, reading nothing',
      async (overrides) => {
        const result = await service.listUsers(support, asking(overrides));

        expect(result).toEqual({
          ok: false,
          status: 403,
          message: 'Only a super admin can see staff accounts.',
        });
        expect(repository.findPage).not.toHaveBeenCalled();
      },
    );

    it('answers 503 when the read failed', async () => {
      repository.findPage.mockResolvedValue(null);

      const result = await service.listUsers(actor, listQuery());

      expect(!result.ok && result.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    });

    it('answers 500 and logs what it did not expect', async () => {
      repository.findPage.mockRejectedValue(new Error('boom'));

      const result = await service.listUsers(actor, listQuery());

      expect(!result.ok && result.status).toBe(500);
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('getUser', () => {
    it('says whether the email is proved and two-step sign-in is on, and gives no secret', async () => {
      repository.findById.mockResolvedValue(
        target({
          passwordHash: SECRET_HASH,
          totpSecretEncrypted: SECRET_TOTP,
          totpEnabledAt: new Date(),
        }),
      );

      const result = await service.getUser(support, 'user-2');

      if (!result.ok) throw new Error('expected the account');
      expect(result.data).toMatchObject({ id: 'user-2', emailVerified: false, twoStepOn: true });
      expect(sorted(Object.keys(result.data))).toEqual(
        sorted([...ALLOWLISTED_KEYS, 'emailVerified', 'twoStepOn']),
      );
    });

    it('reads a proved email and no second factor the other way round', async () => {
      repository.findById.mockResolvedValue(target({ emailVerifiedAt: new Date() }));

      const result = await service.getUser(actor, 'user-2');

      expect(result.ok && result.data).toMatchObject({ emailVerified: true, twoStepOn: false });
    });

    it('answers 500 and logs what it did not expect', async () => {
      repository.findById.mockRejectedValue(new Error('boom'));

      const result = await service.getUser(actor, 'user-2');

      expect(!result.ok && result.status).toBe(500);
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('getUser: last seen', () => {
    it('comes from the sessions, not from the column nothing writes', async () => {
      const seen = new Date('2026-12-20T06:00:00.000Z');
      repository.findLastSeen.mockResolvedValue(seen);

      const result = await service.getUser(actor, 'user-2');

      expect(result.ok && result.data.lastSeenAt).toBe(seen);
      expect(repository.findLastSeen).toHaveBeenCalledWith('user-2');
    });

    it('is null without a session, and 503 when it could not be read', async () => {
      const none = await service.getUser(actor, 'user-2');
      expect(none.ok && none.data.lastSeenAt).toBeNull();

      repository.findLastSeen.mockResolvedValue(null);
      const failed = await service.getUser(actor, 'user-2');
      expect(!failed.ok && failed.status).toBe(503);
    });
  });

  describe('listRecentOrders', () => {
    const placedAt = new Date('2026-12-01T06:00:00.000Z');

    it('returns the number, status, total and date, and nothing else a row might carry', async () => {
      repository.findRecentOrders.mockResolvedValue([
        {
          id: 'order-1',
          orderNumber: 'BB-20261201-000042',
          status: 'DELIVERED',
          totalPoysha: 125_000n,
          placedAt,
          phone: '+8801712345678',
        },
      ]);

      await expect(service.listRecentOrders(support, 'user-2')).resolves.toEqual({
        ok: true,
        data: [
          {
            orderNumber: 'BB-20261201-000042',
            status: 'DELIVERED',
            totalPoysha: 125_000,
            placedAt,
          },
        ],
      });
      expect(repository.findRecentOrders).toHaveBeenCalledWith('user-2');
    });

    it('answers 503 when the orders could not be read', async () => {
      repository.findRecentOrders.mockResolvedValue(null);

      const result = await service.listRecentOrders(actor, 'user-2');

      expect(!result.ok && result.status).toBe(503);
    });

    it('answers 500 and logs what it did not expect', async () => {
      repository.findRecentOrders.mockRejectedValue(new Error('boom'));

      const result = await service.listRecentOrders(actor, 'user-2');

      expect(!result.ok && result.status).toBe(500);
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe.each(['getUser', 'listRecentOrders'] as const)('who %s shows', (method) => {
    it.each([
      [undefined, 404, 'User was not found.'],
      [null, 503, 'The service is temporarily unavailable. Please try again shortly.'],
    ])('answers %s as %i', async (found, status, message) => {
      repository.findById.mockResolvedValue(found);

      await expect(service[method](actor, 'user-2')).resolves.toEqual({
        ok: false,
        status,
        message,
      });
      expect(repository.findRecentOrders).not.toHaveBeenCalled();
    });

    it('refuses SUPPORT a staff account, which a super admin may see', async () => {
      repository.findById.mockResolvedValue(target({ role: UserRole.OPS }));

      await expect(service[method](support, 'user-2')).resolves.toEqual({
        ok: false,
        status: 403,
        message: 'Only a super admin can see staff accounts.',
      });
      expect(repository.findRecentOrders).not.toHaveBeenCalled();
      expect((await service[method](actor, 'user-2')).ok).toBe(true);
    });
  });

  describe('setAccountEnabled', () => {
    it('disables a customer and audits it with the sessions it ended', async () => {
      const result = await service.setAccountEnabled(actor, 'user-2', false);

      expect(result.ok && result.data).toMatchObject({ id: 'user-2', isActive: false });
      expect(repository.changeAccount.mock.calls[0][0]).toBe('user-2');
      expect(written().data).toEqual({ isActive: false });
      expect(auditOfWrite()).toMatchObject({
        actorId: 'user-1',
        actorEmail: 'boss@barakahbazaar.com.bd',
        actorRole: 'SUPER_ADMIN',
        action: 'customer.disabled',
        entityType: 'User',
        entityId: 'user-2',
        after: { sessionsEnded: 4 },
      });
    });

    it.each([
      ['CUSTOMER', true, 'customer.disabled'],
      ['CUSTOMER', false, 'customer.enabled'],
      ['OPS', true, 'staff.disabled'],
      ['OPS', false, 'staff.enabled'],
    ] as const)('names the action for %s, active before: %s, as %s', async (role, was, action) => {
      locked = target({ role, isActive: was });

      await service.setAccountEnabled(actor, 'user-2', !was);

      expect(written().data).toEqual({ isActive: !was });
      expect(auditOfWrite().action).toBe(action);
    });

    it('keeps credentials out of the audit trail', async () => {
      locked = withSecrets();

      await service.setAccountEnabled(actor, 'user-2', false);

      expectNoCredentialsInAudit();
    });

    it.each([true, false])('changes nothing when isActive is already %s', async (isActive) => {
      locked = target({ isActive });

      const result = await service.setAccountEnabled(actor, 'user-2', isActive);

      expect(result.ok && result.data.isActive).toBe(isActive);
      expect(decision).toEqual({ kind: 'keep' });
    });

    describe('by support', () => {
      const support: AuthenticatedUser = { ...actor, role: UserRole.SUPPORT };

      it.each(['SUPER_ADMIN', 'OPS', 'WAREHOUSE', 'MARKETING', 'SUPPORT'] as const)(
        'is refused for a %s account, both ways',
        async (role) => {
          const refused = {
            ok: false,
            status: HttpStatus.FORBIDDEN,
            message: 'Only a super admin can change a staff account.',
          };
          locked = target({ role });
          await expect(service.setAccountEnabled(support, 'user-2', false)).resolves.toEqual(
            refused,
          );

          locked = target({ role, isActive: false });
          await expect(service.setAccountEnabled(support, 'user-2', true)).resolves.toEqual(
            refused,
          );
        },
      );

      it('is allowed for a customer', async () => {
        await expect(service.setAccountEnabled(support, 'user-2', false)).resolves.toMatchObject({
          ok: true,
        });
      });
    });

    it('refuses to act on your own account', async () => {
      // One mistaken click would otherwise lock the operator out of their own system.
      const result = await service.setAccountEnabled(actor, 'user-1', false);

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.FORBIDDEN,
        message:
          'You cannot change your own account here. Ask another super admin to make this change.',
      });
      expect(repository.changeAccount).not.toHaveBeenCalled();
    });

    it('refuses to disable the last enabled super admin', async () => {
      locked = target({ role: UserRole.SUPER_ADMIN });
      otherSuperAdmins = 0;

      const result = await service.setAccountEnabled(actor, 'user-2', false);

      expect(result).toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This is the only super admin. Promote someone else before changing this account.',
      });
    });

    it('allows disabling a super admin while one other remains', async () => {
      locked = target({ role: UserRole.SUPER_ADMIN });

      await expect(service.setAccountEnabled(actor, 'user-2', false)).resolves.toMatchObject({
        ok: true,
      });
    });

    it('enables a super admin even when no other is left', async () => {
      locked = target({ role: UserRole.SUPER_ADMIN, isActive: false });
      otherSuperAdmins = 0;

      await expect(service.setAccountEnabled(actor, 'user-2', true)).resolves.toMatchObject({
        ok: true,
      });
    });

    it('answers 404 for an unknown account', async () => {
      locked = null;

      const result = await service.setAccountEnabled(actor, 'user-9', false);

      expect(!result.ok && result.status).toBe(HttpStatus.NOT_FOUND);
    });
  });

  describe('changeRole', () => {
    it('writes the role to the column, the only place a role now lives', async () => {
      const result = await service.changeRole(actor, 'user-2', { role: UserRole.OPS });

      expect(result.ok && result.data.role).toBe('OPS');
      expect(written().data).toEqual({ role: 'OPS' });
      expect(auditOfWrite().action).toBe('staff.role_changed');
    });

    it('keeps credentials out of the audit trail', async () => {
      locked = withSecrets();

      await service.changeRole(actor, 'user-2', { role: UserRole.OPS });

      expectNoCredentialsInAudit();
    });

    it('is a no-op when the role already matches', async () => {
      const result = await service.changeRole(actor, 'user-2', { role: UserRole.CUSTOMER });

      expect(result.ok).toBe(true);
      expect(decision).toEqual({ kind: 'keep' });
    });

    it('refuses to demote the last super admin', async () => {
      locked = target({ role: UserRole.SUPER_ADMIN });
      otherSuperAdmins = 0;

      const result = await service.changeRole(actor, 'user-2', { role: UserRole.OPS });

      expect(!result.ok && result.status).toBe(HttpStatus.CONFLICT);
      expect(decision?.kind).toBe('refuse');
    });

    it('demotes a disabled super admin, who administers nothing', async () => {
      locked = target({ role: UserRole.SUPER_ADMIN, isActive: false });
      otherSuperAdmins = 0;

      await expect(
        service.changeRole(actor, 'user-2', { role: UserRole.OPS }),
      ).resolves.toMatchObject({ ok: true });
    });
  });

  describe('signOutStaff', () => {
    it('changes nothing on the account itself, and records who did it', async () => {
      locked = target({ role: UserRole.OPS });

      const result = await service.signOutStaff(actor, 'user-2');

      expect(result.ok && result.data.id).toBe('user-2');
      expect(written().data).toEqual({});
      expect(written().clearRecoveryCodes).toBeUndefined();
      expect(auditOfWrite()).toMatchObject({
        actorId: 'user-1',
        action: 'staff.signed_out',
        after: { sessionsEnded: 4 },
      });
    });
  });

  describe('resetTwoStep', () => {
    beforeEach(() => {
      locked = target({
        role: UserRole.OPS,
        totpEnabledAt: new Date(),
        totpSecretEncrypted: SECRET_TOTP,
      });
    });

    it('clears everything the second factor stored, recovery codes included', async () => {
      const result = await service.resetTwoStep(actor, 'user-2');

      expect(result.ok).toBe(true);
      expect(written().data).toEqual({
        totpSecretEncrypted: null,
        totpEnabledAt: null,
        totpLastUsedStep: null,
        totpFailedAttempts: 0,
        totpFirstFailedAt: null,
        totpLockedUntil: null,
      });
      expect(written().clearRecoveryCodes).toBe(true);
      expect(auditOfWrite().action).toBe('staff.two_step_reset');
      expectNoCredentialsInAudit();
    });

    it('answers 409 when there is nothing to reset', async () => {
      locked = target({ role: UserRole.OPS });

      await expect(service.resetTwoStep(actor, 'user-2')).resolves.toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This person has not set up two-step sign-in.',
      });
    });
  });

  describe.each([
    ['setAccountEnabled', () => service.setAccountEnabled(actor, 'user-2', false)],
    ['changeRole', () => service.changeRole(actor, 'user-2', { role: UserRole.OPS })],
    ['signOutStaff', () => service.signOutStaff(actor, 'user-2')],
    ['resetTwoStep', () => service.resetTwoStep(actor, 'user-2')],
  ])('%s, whatever it changes', (_name, act) => {
    it('answers 503 when the change and its audit row rolled back', async () => {
      repository.changeAccount.mockResolvedValue(null);

      await expect(act()).resolves.toEqual({
        ok: false,
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message:
          'The change could not be recorded in the audit trail and was not applied. Please try again.',
      });
    });

    it('answers 404 for an unknown account', async () => {
      locked = null;

      await expect(act()).resolves.toMatchObject({ ok: false, status: 404 });
    });

    it('refuses your own account before touching it', async () => {
      authService.resolveActiveUserId.mockResolvedValue({ ok: true, data: 'user-2' });

      await expect(act()).resolves.toMatchObject({ ok: false, status: 403 });
      expect(repository.changeAccount).not.toHaveBeenCalled();
    });

    it('passes through a caller who is no longer active', async () => {
      authService.resolveActiveUserId.mockResolvedValue({ ok: false, status: 401, message: 'no' });

      await expect(act()).resolves.toMatchObject({ ok: false, status: 401 });
      expect(repository.changeAccount).not.toHaveBeenCalled();
    });

    it('answers 500, logged, when something throws', async () => {
      repository.changeAccount.mockRejectedValue(new Error('boom'));

      await expect(act()).resolves.toMatchObject({ ok: false, status: 500 });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    ['signOutStaff', () => service.signOutStaff(actor, 'user-2')],
    ['resetTwoStep', () => service.resetTwoStep(actor, 'user-2')],
  ])('%s refuses a customer account', async (_name, act) => {
    locked = target({ totpEnabledAt: new Date() });

    await expect(act()).resolves.toEqual({
      ok: false,
      status: HttpStatus.CONFLICT,
      message: 'This is a customer account, not a staff account.',
    });
  });

  describe('createCustomer', () => {
    const dto = (overrides: Partial<CreateCustomerDto> = {}): CreateCustomerDto =>
      Object.assign(new CreateCustomerDto(), {
        email: '  Aisha@Example.COM ',
        fullName: '  Aisha Rahman ',
        ...overrides,
      });
    const created = () =>
      userFixture({
        id: 'user-9',
        email: 'aisha@example.com',
        fullName: 'Aisha Rahman',
        role: UserRole.CUSTOMER,
        passwordHash: SECRET_HASH,
      });

    beforeEach(() => {
      repository.createCustomerAudited.mockResolvedValue({ kind: 'created', user: created() });
    });

    it('answers only the allowlisted user and the queued flag, with no credential', async () => {
      const result = await service.createCustomer(actor, dto());

      expect(result).toStrictEqual({
        ok: true,
        data: {
          user: {
            id: 'user-9',
            email: 'aisha@example.com',
            phone: created().phone,
            fullName: 'Aisha Rahman',
            role: 'CUSTOMER',
            isActive: true,
            lastSeenAt: created().lastSeenAt,
            createdAt: created().createdAt,
          },
          passwordSetupEmailQueued: true,
        },
      });
      const serialised = JSON.stringify(result);
      expect(serialised).not.toContain(SECRET_HASH);
      expect(serialised).not.toMatch(/[A-Za-z0-9_-]{43}/);
    });

    it('stores the email lowercased and trimmed, the name trimmed and the language BN by default', async () => {
      await service.createCustomer(actor, dto());

      expect(repository.createCustomerAudited.mock.calls[0][0]).toEqual({
        email: 'aisha@example.com',
        fullName: 'Aisha Rahman',
        preferredLanguage: 'BN',
        passwordHash: SECRET_HASH,
      });
    });

    it('says no email is on its way while email is off', async () => {
      emailProvider = 'noop';

      await expect(service.createCustomer(actor, dto())).resolves.toMatchObject({
        ok: true,
        data: { passwordSetupEmailQueued: false },
      });
    });

    it('keeps an explicit language', async () => {
      await service.createCustomer(actor, dto({ preferredLanguage: 'EN' }));

      expect(repository.createCustomerAudited.mock.calls[0][0].preferredLanguage).toBe('EN');
    });

    it('hashes a random 43-character value that differs on every call', async () => {
      await service.createCustomer(actor, dto());
      await service.createCustomer(actor, dto());

      const [first, second] = hasher.hash.mock.calls.map((call: string[]) => call[0]);
      expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(second).not.toBe(first);
    });

    it('never puts the plaintext password in any log level or the result', async () => {
      const result = await service.createCustomer(actor, dto());

      const plaintext = hasher.hash.mock.calls[0][0] as string;
      const logged = [
        logger.error,
        logger.warn,
        logger.info,
        logger.debug,
        logger.trace,
        logger.fatal,
      ].map((method) => method.mock.calls);
      expect(JSON.stringify([result, logged])).not.toContain(plaintext);
    });

    it('requests the reset with the normalized email, after the create', async () => {
      await service.createCustomer(actor, dto());

      expect(passwordReset.request).toHaveBeenCalledWith('aisha@example.com');
      expect(repository.createCustomerAudited.mock.invocationCallOrder[0]).toBeLessThan(
        passwordReset.request.mock.invocationCallOrder[0],
      );
    });

    it('audits the creation with the allowlisted after-state and no before or hash', async () => {
      await service.createCustomer(actor, dto());

      const build = repository.createCustomerAudited.mock.calls[0][1] as (
        row: unknown,
      ) => Record<string, unknown>;
      const audit = build(created());

      expect(audit).toMatchObject({
        actorId: 'user-1',
        action: 'customer.created_by_staff',
        entityType: 'User',
        entityId: 'user-9',
        before: undefined,
      });
      expect(JSON.stringify(audit)).not.toContain(SECRET_HASH);
      expect(Object.keys(audit.after as object).sort((a, b) => a.localeCompare(b))).toEqual(
        ALLOWLISTED_KEYS,
      );
    });

    it('answers 409 when the email already has an account and sends no reset', async () => {
      repository.createCustomerAudited.mockResolvedValue({ kind: 'exists' });

      await expect(service.createCustomer(actor, dto())).resolves.toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'An account already exists for that email address.',
      });
      expect(passwordReset.request).not.toHaveBeenCalled();
    });

    it('answers 503 AuditTrailUnavailable when the write failed and sends no reset', async () => {
      repository.createCustomerAudited.mockResolvedValue(null);

      await expect(service.createCustomer(actor, dto())).resolves.toEqual({
        ok: false,
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message:
          'The change could not be recorded in the audit trail and was not applied. Please try again.',
      });
      expect(passwordReset.request).not.toHaveBeenCalled();
    });

    it('answers 409 for an existing mixed-case address before hashing or creating anything', async () => {
      users.findByEmail.mockResolvedValue(userFixture({ email: 'Aisha@Example.com' }));

      await expect(service.createCustomer(actor, dto())).resolves.toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'An account already exists for that email address.',
      });
      expect(users.findByEmail).toHaveBeenCalledWith('aisha@example.com');
      expect(hasher.hash).not.toHaveBeenCalled();
      expect(repository.createCustomerAudited).not.toHaveBeenCalled();
      expect(passwordReset.request).not.toHaveBeenCalled();
    });

    it('answers 503 when the existence lookup faults, without hashing or creating', async () => {
      users.findByEmail.mockResolvedValue(null);

      await expect(service.createCustomer(actor, dto())).resolves.toEqual({
        ok: false,
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'The service is temporarily unavailable. Please try again shortly.',
      });
      expect(hasher.hash).not.toHaveBeenCalled();
      expect(repository.createCustomerAudited).not.toHaveBeenCalled();
    });

    it('still answers ok when the reset request rejects, and logs a warning without the email', async () => {
      passwordReset.request.mockRejectedValue(new Error('smtp down'));

      const result = await service.createCustomer(actor, dto());

      expect(result).toMatchObject({ ok: true, data: { passwordSetupEmailQueued: true } });
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('aisha@example.com');
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('still answers ok when the reset request resolves a failure', async () => {
      passwordReset.request.mockResolvedValue({
        ok: false,
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'no',
      });

      await expect(service.createCustomer(actor, dto())).resolves.toMatchObject({
        ok: true,
        data: { passwordSetupEmailQueued: true },
      });
    });

    it('passes through a failed actor resolution without creating anything', async () => {
      authService.resolveActiveUserId.mockResolvedValue({
        ok: false,
        status: HttpStatus.UNAUTHORIZED,
        message: 'no',
      });

      await expect(service.createCustomer(actor, dto())).resolves.toMatchObject({
        ok: false,
        status: HttpStatus.UNAUTHORIZED,
      });
      expect(repository.createCustomerAudited).not.toHaveBeenCalled();
    });

    it('answers 500 and logs when something throws', async () => {
      hasher.hash.mockRejectedValue(new Error('boom'));

      await expect(service.createCustomer(actor, dto())).resolves.toMatchObject({
        ok: false,
        status: HttpStatus.INTERNAL_SERVER_ERROR,
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });
});
