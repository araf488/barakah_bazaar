import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { User, UserRole } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { userFixture } from '../../../test/support/user-fixtures';
import { AuthService } from '../auth/auth.service';
import { AuditLogWriteData } from './audit-log.repository';
import { StaffProfileRepository } from './staff-profile.repository';
import { StaffProfileService } from './staff-profile.service';

const staff: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-1',
  email: 'rahim@barakahbazaar.com.bd',
  role: UserRole.WAREHOUSE,
};
const saved = userFixture({
  role: UserRole.WAREHOUSE,
  email: 'rahim@barakahbazaar.com.bd',
  fullName: 'Rahim Khan',
  phone: '+8801712345678',
  // eslint-disable-next-line sonarjs/no-hardcoded-passwords -- a fixture hash, not a credential
  passwordHash: 'never-shown',
  totpSecretEncrypted: 'never-shown',
});

describe('StaffProfileService', () => {
  let repository: { updateAudited: jest.Mock };
  let authService: { resolveActiveUserId: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: StaffProfileService;

  beforeEach(() => {
    repository = { updateAudited: jest.fn().mockResolvedValue({ kind: 'changed', user: saved }) };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    service = new StaffProfileService(
      repository as unknown as StaffProfileRepository,
      authService as unknown as AuthService,
      logger,
    );
  });

  it('saves the phone in its stored form, on the caller’s own account', async () => {
    const result = await service.update(staff, { fullName: 'Rahim Khan', phone: '01712345678' });

    expect(repository.updateAudited).toHaveBeenCalledWith(
      'user-1',
      { fullName: 'Rahim Khan', phone: '+8801712345678' },
      expect.any(Function),
    );
    expect(result).toEqual({
      ok: true,
      data: {
        id: 'user-1',
        email: 'rahim@barakahbazaar.com.bd',
        phone: '+8801712345678',
        phoneVerified: false,
        fullName: 'Rahim Khan',
        role: 'WAREHOUSE',
        createdAt: saved.createdAt,
      },
    });
  });

  it('takes the phone away when it is null', async () => {
    await service.update(staff, { fullName: 'Rahim Khan', phone: null });

    expect(repository.updateAudited.mock.calls[0][1]).toEqual({
      fullName: 'Rahim Khan',
      phone: null,
    });
  });

  it('audits only the name and the phone, never the rest of the row', async () => {
    await service.update(staff, { fullName: 'Rahim Khan', phone: null });
    const audit = repository.updateAudited.mock.calls[0][2] as (
      before: User,
      after: User,
    ) => AuditLogWriteData;

    expect(audit(userFixture({ fullName: null, phone: null }), saved)).toEqual({
      actorId: 'user-1',
      actorEmail: 'rahim@barakahbazaar.com.bd',
      actorRole: 'WAREHOUSE',
      action: 'staff.profile_updated',
      entityType: 'User',
      entityId: 'user-1',
      before: { fullName: null, phone: null },
      after: { fullName: 'Rahim Khan', phone: '+8801712345678' },
      requestId: null,
    });
  });

  it('answers with the profile when nothing had to change', async () => {
    repository.updateAudited.mockResolvedValue({ kind: 'unchanged', user: saved });

    const result = await service.update(staff, { fullName: 'Rahim Khan', phone: '01712345678' });

    expect(result.ok && result.data.fullName).toBe('Rahim Khan');
  });

  it.each([
    [{ kind: 'phone-in-use' }, 409, 'This number is already linked to another account.'],
    [undefined, 404, 'User was not found.'],
    [
      null,
      503,
      'The change could not be recorded in the audit trail and was not applied. Please try again.',
    ],
  ])('turns %j into %i', async (outcome, status, message) => {
    repository.updateAudited.mockResolvedValue(outcome);

    await expect(service.update(staff, { fullName: 'A', phone: null })).resolves.toEqual({
      ok: false,
      status,
      message,
    });
  });

  it('passes a refused caller straight through without writing', async () => {
    const refusal = { ok: false, status: 403, message: 'This account has been disabled.' };
    authService.resolveActiveUserId.mockResolvedValue(refusal);

    await expect(service.update(staff, { fullName: 'A', phone: null })).resolves.toBe(refusal);
    expect(repository.updateAudited).not.toHaveBeenCalled();
  });

  it('answers 500 and logs when something throws, without the phone in the log', async () => {
    const failure = new Error('unexpected');
    repository.updateAudited.mockRejectedValue(failure);

    const result = await service.update(staff, { fullName: 'A', phone: '01712345678' });

    expect(!result.ok && result.status).toBe(500);
    expect(logger.error).toHaveBeenCalledWith(
      { err: failure, userId: 'user-1' },
      'Exception occurred in StaffProfileService.update',
    );
  });
});
