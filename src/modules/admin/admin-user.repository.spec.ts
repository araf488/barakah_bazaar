import { PinoLogger } from 'nestjs-pino';
import { Prisma } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { createMockLogger } from '../../../test/support/mocks';
import { userFixture } from '../../../test/support/user-fixtures';
import { UserRole } from '../../infra/prisma/prisma-client';
import { SessionCachePort } from '../auth/sessions/session-cache.port';
import { AccountDecision, AdminUserRepository } from './admin-user.repository';
import { AccountGroup } from './admin.constants';
import { AuditLogRepository } from './audit-log.repository';
import { AdminUserQueryDto } from './dto/admin-user.dto';

const query = (overrides: Partial<AdminUserQueryDto> = {}): AdminUserQueryDto =>
  Object.assign(new AdminUserQueryDto(), overrides);

describe('AdminUserRepository', () => {
  let user: {
    findUnique: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
  };
  let order: { findMany: jest.Mock };
  let session: { updateMany: jest.Mock; aggregate: jest.Mock };
  let mfaRecoveryCode: { deleteMany: jest.Mock };
  let tx: {
    user: typeof user;
    session: typeof session;
    mfaRecoveryCode: typeof mfaRecoveryCode;
    $queryRaw: jest.Mock;
  };
  let prisma: {
    user: typeof user;
    order: typeof order;
    session: typeof session;
    $transaction: jest.Mock;
  };
  let auditLog: { appendWithin: jest.Mock };
  let sessionCache: { invalidateUser: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let repository: AdminUserRepository;

  beforeEach(() => {
    user = {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    };
    order = { findMany: jest.fn() };
    session = {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      aggregate: jest.fn(),
    };
    mfaRecoveryCode = { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) };
    tx = { user, session, mfaRecoveryCode, $queryRaw: jest.fn().mockResolvedValue([]) };
    prisma = {
      user,
      order,
      session,
      $transaction: jest.fn((arg: unknown) =>
        Array.isArray(arg)
          ? Promise.all(arg as Promise<unknown>[])
          : (arg as (client: typeof tx) => unknown)(tx),
      ),
    };
    auditLog = { appendWithin: jest.fn().mockResolvedValue(undefined) };
    sessionCache = { invalidateUser: jest.fn().mockResolvedValue(undefined) };
    logger = createMockLogger();
    repository = new AdminUserRepository(
      prisma as unknown as PrismaService,
      auditLog as unknown as AuditLogRepository,
      sessionCache as unknown as SessionCachePort,
      logger,
    );
  });

  describe('findPage', () => {
    const whereOf = async (overrides: Partial<AdminUserQueryDto>, group?: AccountGroup) => {
      await repository.findPage(query(overrides), group);
      const [args] = user.findMany.mock.calls[0] as [{ where: Prisma.UserWhereInput }];
      return args.where;
    };

    beforeEach(() => {
      user.findMany.mockResolvedValue([userFixture()]);
      user.count.mockResolvedValue(1);
    });

    it('returns the page with its total', async () => {
      await expect(repository.findPage(query(), undefined)).resolves.toEqual({
        items: [userFixture()],
        total: 1,
      });
    });

    it('reads the newest first, settling a tie so no account is on two pages', async () => {
      await repository.findPage(query({ page: 3, limit: 20 }), undefined);

      expect(user.findMany.mock.calls[0][0]).toMatchObject({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 40,
        take: 20,
      });
    });

    it('searches the email and the name together', async () => {
      expect((await whereOf({ search: ' rahim ' })).OR).toEqual([
        { email: { contains: 'rahim', mode: 'insensitive' } },
        { fullName: { contains: 'rahim', mode: 'insensitive' } },
      ]);
    });

    it('also searches the phone for a number, however it is written', async () => {
      expect((await whereOf({ search: '01712 345-678' })).OR).toContainEqual({
        phone: { contains: '1712345678' },
      });
    });

    it('narrows by role', async () => {
      expect((await whereOf({ role: UserRole.OPS })).role).toBe('OPS');
    });

    it('narrows to customers, or to everyone else', async () => {
      expect(await whereOf({}, 'customer')).toEqual({ AND: { role: 'CUSTOMER' } });

      user.findMany.mockClear();
      expect(await whereOf({}, 'staff')).toEqual({ AND: { role: { not: 'CUSTOMER' } } });
    });

    it('keeps the group beside a role, a search and a state, and counts the same accounts', async () => {
      const where = await whereOf({ role: UserRole.OPS, search: 'a', isActive: true }, 'customer');

      expect(where).toMatchObject({ AND: { role: 'CUSTOMER' }, role: 'OPS', isActive: true });
      expect(where.OR).toHaveLength(2);
      expect(user.count).toHaveBeenCalledWith({ where });
    });

    it('distinguishes disabled accounts from an absent filter', async () => {
      expect((await whereOf({ isActive: false })).isActive).toBe(false);
    });

    it('applies no filter when none was asked for', async () => {
      expect(await whereOf({})).toEqual({});
    });

    it('returns null when the read failed', async () => {
      prisma.$transaction.mockRejectedValue(new Error('connection refused'));

      await expect(repository.findPage(query(), undefined)).resolves.toBeNull();
    });
  });

  describe('findById', () => {
    it('returns the account', async () => {
      user.findUnique.mockResolvedValue(userFixture());

      await expect(repository.findById('user-1')).resolves.toEqual(userFixture());
      expect(user.findUnique).toHaveBeenCalledWith({ where: { id: 'user-1' } });
    });

    it('tells a missing account from a failed read', async () => {
      user.findUnique.mockResolvedValueOnce(null);
      await expect(repository.findById('user-1')).resolves.toBeUndefined();

      user.findUnique.mockRejectedValueOnce(new Error('connection refused'));
      await expect(repository.findById('user-1')).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('findLastSeen', () => {
    const EARLY = new Date('2026-12-01T06:00:00.000Z');
    const LATE = new Date('2026-12-20T06:00:00.000Z');

    it.each([
      ['a session in use', { lastUsedAt: LATE, createdAt: EARLY }, LATE],
      ['a newer one not used yet', { lastUsedAt: EARLY, createdAt: LATE }, LATE],
      ['one never used', { lastUsedAt: null, createdAt: EARLY }, EARLY],
      ['no session', { lastUsedAt: null, createdAt: null }, undefined],
    ])('reads %s', async (_case, latest, expected) => {
      session.aggregate.mockResolvedValue({ _max: latest });

      await expect(repository.findLastSeen('user-1')).resolves.toEqual(expected);
      expect(session.aggregate).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        _max: { lastUsedAt: true, createdAt: true },
      });
    });

    it('returns null when the read failed', async () => {
      session.aggregate.mockRejectedValue(new Error('connection refused'));

      await expect(repository.findLastSeen('user-1')).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('findRecentOrders', () => {
    it('reads the last ten, newest first, and only the four columns staff may see', async () => {
      order.findMany.mockResolvedValue([]);

      await expect(repository.findRecentOrders('user-1')).resolves.toEqual([]);

      expect(order.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        take: 10,
        select: { orderNumber: true, status: true, totalPoysha: true, placedAt: true },
      });
    });

    it('returns null when the read failed', async () => {
      order.findMany.mockRejectedValue(new Error('connection refused'));

      await expect(repository.findRecentOrders('user-1')).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('changeAccount', () => {
    const write = (overrides: Partial<Extract<AccountDecision, { kind: 'write' }>> = {}) => ({
      kind: 'write' as const,
      data: { isActive: false },
      audit: () => ({ action: 'x' }) as never,
      ...overrides,
    });

    beforeEach(() => {
      user.findUnique.mockResolvedValue(userFixture({ id: 'user-2' }));
      user.count.mockResolvedValue(1);
      user.update.mockResolvedValue(userFixture({ id: 'user-2', isActive: false }));
    });

    it('locks the account and every enabled super admin, in id order, before reading anything', async () => {
      await repository.changeAccount('user-2', () => write());

      const [parts, ...values] = tx.$queryRaw.mock.calls[0] as [string[], ...unknown[]];
      const sql = parts.join('?').replace(/\s+/g, ' ').trim();
      expect(sql).toBe(
        "SELECT id FROM users WHERE id = ?::uuid OR (role = 'SUPER_ADMIN' AND is_active) ORDER BY id FOR UPDATE",
      );
      expect(values).toEqual(['user-2']);
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        user.findUnique.mock.invocationCallOrder[0],
      );
    });

    it('decides on the locked row and on the enabled super admins other than the target', async () => {
      user.count.mockResolvedValue(3);
      const decide = jest.fn().mockReturnValue(write());

      await repository.changeAccount('user-2', decide);

      expect(decide).toHaveBeenCalledWith(userFixture({ id: 'user-2' }), 3);
      expect(user.count).toHaveBeenCalledWith({
        where: { role: 'SUPER_ADMIN', isActive: true, id: { not: 'user-2' } },
      });
    });

    it('writes the row, ends its live sessions and records how many, in one transaction', async () => {
      session.updateMany.mockResolvedValue({ count: 2 });
      const audit = jest.fn().mockReturnValue({ action: 'x' });

      const result = await repository.changeAccount('user-2', () => write({ audit }));

      const updated = userFixture({ id: 'user-2', isActive: false });
      expect(result).toEqual({ kind: 'changed', user: updated });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(user.update).toHaveBeenCalledWith({
        where: { id: 'user-2' },
        data: { isActive: false },
      });
      expect(session.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-2', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(audit).toHaveBeenCalledWith(updated, 2);
      expect(auditLog.appendWithin).toHaveBeenCalledWith(tx, { action: 'x' });
      expect(mfaRecoveryCode.deleteMany).not.toHaveBeenCalled();
    });

    it('deletes the recovery codes when asked to', async () => {
      await repository.changeAccount('user-2', () => write({ clearRecoveryCodes: true }));

      expect(mfaRecoveryCode.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-2' } });
    });

    const expectNothingWritten = (): void => {
      expect(user.update).not.toHaveBeenCalled();
      expect(session.updateMany).not.toHaveBeenCalled();
      expect(auditLog.appendWithin).not.toHaveBeenCalled();
      expect(sessionCache.invalidateUser).not.toHaveBeenCalled();
    };

    it('writes nothing and signs nobody out when the account is already as asked', async () => {
      await expect(repository.changeAccount('user-2', () => ({ kind: 'keep' }))).resolves.toEqual({
        kind: 'unchanged',
        user: userFixture({ id: 'user-2' }),
      });
      expectNothingWritten();
    });

    it('hands a refusal back and writes nothing', async () => {
      const refusal = { ok: false as const, status: 409, message: 'no' };

      await expect(
        repository.changeAccount('user-2', () => ({ kind: 'refuse', refusal })),
      ).resolves.toEqual({ kind: 'refused', refusal });
      expectNothingWritten();
    });

    it('answers undefined for an unknown account, without asking for a decision', async () => {
      user.findUnique.mockResolvedValue(null);
      const decide = jest.fn();

      await expect(repository.changeAccount('user-9', decide)).resolves.toBeUndefined();
      expect(decide).not.toHaveBeenCalled();
      expectNothingWritten();
    });

    it.each([
      ['the lock', () => tx.$queryRaw],
      ['the update', () => user.update],
      ['ending the sessions', () => session.updateMany],
      ['the audit row', () => auditLog.appendWithin],
    ])('answers null, logged, when %s fails', async (_name, broken) => {
      broken().mockRejectedValue(new Error('connection refused'));

      await expect(repository.changeAccount('user-2', () => write())).resolves.toBeNull();
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(sessionCache.invalidateUser).not.toHaveBeenCalled();
    });

    it('clears the cached sessions once the transaction has committed', async () => {
      await repository.changeAccount('user-2', () => write());

      expect(sessionCache.invalidateUser).toHaveBeenCalledWith('user-2');
      expect(auditLog.appendWithin.mock.invocationCallOrder[0]).toBeLessThan(
        sessionCache.invalidateUser.mock.invocationCallOrder[0],
      );
    });

    it('does not report a committed change as failed when the cache cannot be cleared', async () => {
      sessionCache.invalidateUser.mockRejectedValue(new Error('redis down'));

      await expect(repository.changeAccount('user-2', () => write())).resolves.toMatchObject({
        kind: 'changed',
      });
      expect(logger.warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('createCustomerAudited', () => {
    const data = {
      email: 'aisha@example.com',
      fullName: 'Aisha Rahman',
      preferredLanguage: 'BN' as const,
      passwordHash: 'scrypt$x',
    };

    it('creates a CUSTOMER even when the data somehow carries a role', async () => {
      user.create.mockResolvedValue(userFixture({ id: 'user-9' }));

      const result = await repository.createCustomerAudited(
        { ...data, role: 'SUPER_ADMIN' } as never,
        () => ({}) as never,
      );

      expect(result).toEqual({ kind: 'created', user: userFixture({ id: 'user-9' }) });
      expect(user.create).toHaveBeenCalledWith({
        data: {
          ...data,
          role: 'CUSTOMER',
          isActive: true,
          emailVerifiedAt: null,
        },
      });
    });

    it('writes the audit row in the same transaction, built from the created row', async () => {
      const created = userFixture({ id: 'user-9' });
      user.create.mockResolvedValue(created);
      const audit = jest.fn().mockReturnValue({ action: 'x' });

      await repository.createCustomerAudited(data, audit);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(audit).toHaveBeenCalledWith(created);
      expect(auditLog.appendWithin).toHaveBeenCalledWith(expect.anything(), { action: 'x' });
    });

    it('answers exists on a unique-email rejection, logged at info and not as an error', async () => {
      user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(repository.createCustomerAudited(data, () => ({}) as never)).resolves.toEqual({
        kind: 'exists',
      });
      expect(logger.info).toHaveBeenCalledTimes(1);
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('answers null when the audit half throws', async () => {
      user.create.mockResolvedValue(userFixture());
      auditLog.appendWithin.mockRejectedValue(new Error('audit insert failed'));

      await expect(repository.createCustomerAudited(data, () => ({}) as never)).resolves.toBeNull();
    });

    it('answers null on any other fault and never logs the hash', async () => {
      user.create.mockRejectedValue(new Error('connection refused'));

      await expect(repository.createCustomerAudited(data, () => ({}) as never)).resolves.toBeNull();
      const logged = JSON.stringify([
        ...logger.error.mock.calls,
        ...logger.info.mock.calls,
        ...logger.warn.mock.calls,
      ]);
      expect(logged).not.toContain('scrypt$x');
    });
  });
});
