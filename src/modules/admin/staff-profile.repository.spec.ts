import { PinoLogger } from 'nestjs-pino';
import { Prisma, User, UserRole } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { createMockLogger } from '../../../test/support/mocks';
import { userFixture } from '../../../test/support/user-fixtures';
import { SessionCachePort } from '../auth/sessions/session-cache.port';
import { AuditLogRepository, AuditLogWriteData } from './audit-log.repository';
import { StaffProfileRepository } from './staff-profile.repository';

const CONFIRMED_AT = new Date('2026-09-01T00:00:00.000Z');
const stored = userFixture({
  role: UserRole.OPS,
  fullName: 'Rahim Uddin',
  phone: '+8801711111111',
  phoneVerifiedAt: CONFIRMED_AT,
});
const AUDIT_ROW = { action: 'staff.profile_updated' } as AuditLogWriteData;

describe('StaffProfileRepository', () => {
  let tx: { $queryRaw: jest.Mock; user: { findUnique: jest.Mock; update: jest.Mock } };
  let auditLog: { appendWithin: jest.Mock };
  let sessionCache: { invalidateUser: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let audit: jest.Mock<AuditLogWriteData, [User, User]>;
  let repository: StaffProfileRepository;

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      user: {
        findUnique: jest.fn().mockResolvedValue(stored),
        update: jest.fn(({ data }: { data: Partial<User> }) =>
          Promise.resolve({ ...stored, ...data }),
        ),
      },
    };
    auditLog = { appendWithin: jest.fn().mockResolvedValue(undefined) };
    sessionCache = { invalidateUser: jest.fn().mockResolvedValue(undefined) };
    logger = createMockLogger();
    audit = jest.fn<AuditLogWriteData, [User, User]>().mockReturnValue(AUDIT_ROW);
    repository = new StaffProfileRepository(
      {
        $transaction: (work: (client: typeof tx) => unknown) => work(tx),
      } as unknown as PrismaService,
      auditLog as unknown as AuditLogRepository,
      sessionCache as unknown as SessionCachePort,
      logger,
    );
  });

  it('writes the caller’s own row, and the audit row from both sides of the change', async () => {
    const result = await repository.updateAudited(
      'user-1',
      { fullName: 'Rahim Khan', phone: '+8801711111111' },
      audit,
    );

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { fullName: 'Rahim Khan', phone: '+8801711111111' },
    });
    expect(result).toEqual({ kind: 'changed', user: { ...stored, fullName: 'Rahim Khan' } });
    expect(audit).toHaveBeenCalledWith(stored, { ...stored, fullName: 'Rahim Khan' });
    expect(auditLog.appendWithin).toHaveBeenCalledWith(tx, AUDIT_ROW);
  });

  it('locks the row before reading what it replaces', async () => {
    await repository.updateAudited('user-1', { fullName: 'A', phone: null }, audit);

    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.user.findUnique.mock.invocationCallOrder[0],
    );
  });

  it.each([['+8801822222222'], [null]])(
    'no longer counts the phone as confirmed once it is %s',
    async (phone) => {
      await repository.updateAudited('user-1', { fullName: 'Rahim Uddin', phone }, audit);

      expect(tx.user.update.mock.calls[0][0].data).toEqual({
        fullName: 'Rahim Uddin',
        phone,
        phoneVerifiedAt: null,
      });
    },
  );

  it('writes nothing when nothing changed', async () => {
    const result = await repository.updateAudited(
      'user-1',
      { fullName: 'Rahim Uddin', phone: '+8801711111111' },
      audit,
    );

    expect(result).toEqual({ kind: 'unchanged', user: stored });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(auditLog.appendWithin).not.toHaveBeenCalled();
    expect(sessionCache.invalidateUser).not.toHaveBeenCalled();
  });

  it('answers undefined for an account that is gone', async () => {
    tx.user.findUnique.mockResolvedValue(null);

    await expect(
      repository.updateAudited('user-1', { fullName: 'A', phone: null }, audit),
    ).resolves.toBeUndefined();
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('says so when another account has the number, without logging it as a fault', async () => {
    tx.user.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' }),
    );

    await expect(
      repository.updateAudited('user-1', { fullName: 'A', phone: '+8801822222222' }, audit),
    ).resolves.toEqual({ kind: 'phone-in-use' });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('answers null and logs when the audit row cannot be written', async () => {
    const failure = new Error('audit down');
    auditLog.appendWithin.mockRejectedValue(failure);

    await expect(
      repository.updateAudited('user-1', { fullName: 'A', phone: null }, audit),
    ).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledWith(
      { err: failure, userId: 'user-1' },
      'Exception occurred in StaffProfileRepository.updateAudited',
    );
    expect(sessionCache.invalidateUser).not.toHaveBeenCalled();
  });

  it('drops the cached sessions, which hold the phone, and survives that failing', async () => {
    sessionCache.invalidateUser.mockRejectedValue(new Error('redis down'));

    const result = await repository.updateAudited('user-1', { fullName: 'A', phone: null }, audit);

    expect(result?.kind).toBe('changed');
    expect(sessionCache.invalidateUser).toHaveBeenCalledWith('user-1');
    expect(logger.warn).toHaveBeenCalled();
  });
});
