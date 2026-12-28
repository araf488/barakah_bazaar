import { createHash } from 'node:crypto';
import { PinoLogger } from 'nestjs-pino';
import { StaffInvitationStatus, UserRole } from '../../infra/prisma/prisma-client';
import { createMockConfig, createMockLogger } from '../../../test/support/mocks';
import { userFixture } from '../../../test/support/user-fixtures';
import { AuthRepository } from '../auth/auth.repository';
import { StaffBootstrapService } from './staff-bootstrap.service';
import { StaffInvitationRepository } from './staff-invitation.repository';

const TOKEN = 'operator-chosen-token-0123456789abcdefghijkl';
const TOKEN_HASH = createHash('sha256').update(TOKEN).digest('hex');
const EMAIL = 'owner@barakahstore.org';
const DAY_MS = 24 * 60 * 60 * 1000;

const hourFromNow = () => new Date(Date.now() + 60 * 60 * 1000);
const hourAgo = () => new Date(Date.now() - 60 * 60 * 1000);

const invitation = (overrides = {}) => ({
  id: 'inv-boot',
  email: EMAIL,
  role: UserRole.SUPER_ADMIN,
  tokenHash: TOKEN_HASH,
  status: StaffInvitationStatus.PENDING,
  expiresAt: hourFromNow(),
  invitedBy: null,
  acceptedBy: null,
  acceptedAt: null,
  revokedBy: null,
  revokedAt: null,
  createdAt: new Date('2026-12-27T00:00:00.000Z'),
  updatedAt: new Date('2026-12-27T00:00:00.000Z'),
  ...overrides,
});

describe('StaffBootstrapService', () => {
  let repository: {
    findByTokenHash: jest.Mock;
    findOpenForEmail: jest.Mock;
    createBootstrap: jest.Mock;
    rotateBootstrap: jest.Mock;
  };
  let users: { findByEmail: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;

  const build = (env: Record<string, unknown> = {}) =>
    new StaffBootstrapService(
      repository as unknown as StaffInvitationRepository,
      users as unknown as AuthRepository,
      createMockConfig({
        BOOTSTRAP_SUPER_ADMIN_EMAIL: 'Owner@BarakahStore.org',
        BOOTSTRAP_SUPER_ADMIN_TOKEN: TOKEN,
        ...env,
      }),
      logger,
    );

  /** Every argument passed to every log call, flattened to one string. */
  const everythingLogged = () =>
    JSON.stringify([logger.info.mock.calls, logger.warn.mock.calls, logger.error.mock.calls]);

  beforeEach(() => {
    repository = {
      findByTokenHash: jest.fn().mockResolvedValue(undefined),
      findOpenForEmail: jest.fn().mockResolvedValue(undefined),
      createBootstrap: jest
        .fn()
        .mockImplementation((data) => Promise.resolve(invitation({ ...data }))),
      rotateBootstrap: jest
        .fn()
        .mockImplementation((id, data) => Promise.resolve(invitation({ id, ...data }))),
    };
    users = { findByEmail: jest.fn().mockResolvedValue(undefined) };
    logger = createMockLogger();
  });

  describe('when BOOTSTRAP_SUPER_ADMIN_* is not set', () => {
    it('does nothing at all', async () => {
      await build({
        BOOTSTRAP_SUPER_ADMIN_EMAIL: undefined,
        BOOTSTRAP_SUPER_ADMIN_TOKEN: undefined,
      }).onApplicationBootstrap();

      expect(users.findByEmail).not.toHaveBeenCalled();
      expect(repository.createBootstrap).not.toHaveBeenCalled();
      expect(repository.rotateBootstrap).not.toHaveBeenCalled();
    });

    it('does nothing when only the email is set', async () => {
      await build({ BOOTSTRAP_SUPER_ADMIN_TOKEN: undefined }).ensureBootstrapInvitation();

      expect(users.findByEmail).not.toHaveBeenCalled();
    });
  });

  describe('opening an invitation', () => {
    it('opens a SUPER_ADMIN invitation for the lowercased address, storing only the token hash', async () => {
      await build().onApplicationBootstrap();

      expect(users.findByEmail).toHaveBeenCalledWith('owner@barakahstore.org');
      expect(repository.createBootstrap).toHaveBeenCalledWith({
        email: 'owner@barakahstore.org',
        tokenHash: TOKEN_HASH,
        expiresAt: expect.any(Date),
      });
    });

    it('gives the invitation the usual seven days', async () => {
      const before = Date.now();

      await build().ensureBootstrapInvitation();

      const { expiresAt } = repository.createBootstrap.mock.calls[0][0] as { expiresAt: Date };
      expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + 7 * DAY_MS);
      expect(expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 7 * DAY_MS);
    });

    it('opens a new one when a staff invitation for the address has expired', async () => {
      repository.findOpenForEmail.mockResolvedValue(
        invitation({ id: 'inv-staff', invitedBy: 'user-1', expiresAt: hourAgo() }),
      );

      await build().ensureBootstrapInvitation();

      expect(repository.createBootstrap).toHaveBeenCalled();
      expect(repository.rotateBootstrap).not.toHaveBeenCalled();
    });

    it('rotates an older open bootstrap invitation onto the new token instead of opening a second', async () => {
      repository.findOpenForEmail.mockResolvedValue(
        invitation({ id: 'inv-old', tokenHash: 'old-hash' }),
      );

      await build().ensureBootstrapInvitation();

      expect(repository.rotateBootstrap).toHaveBeenCalledWith('inv-old', {
        tokenHash: TOKEN_HASH,
        expiresAt: expect.any(Date),
      });
      expect(repository.createBootstrap).not.toHaveBeenCalled();
    });

    it('rotates an expired bootstrap invitation too, restarting its deadline', async () => {
      repository.findOpenForEmail.mockResolvedValue(
        invitation({ id: 'inv-old', tokenHash: 'old-hash', expiresAt: hourAgo() }),
      );

      await build().ensureBootstrapInvitation();

      expect(repository.rotateBootstrap).toHaveBeenCalledWith('inv-old', expect.anything());
    });

    it('logs the opened invitation without the token or its hash', async () => {
      await build().ensureBootstrapInvitation();

      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'owner@barakahstore.org', invitationId: 'inv-boot' }),
        'Bootstrap SUPER_ADMIN invitation opened: take it up at /admin/accept-invitation',
      );
      expect(everythingLogged()).not.toContain(TOKEN);
      expect(everythingLogged()).not.toContain(TOKEN_HASH);
    });
  });

  describe('nothing to open', () => {
    it('stops when the address already has an account, whatever its role', async () => {
      users.findByEmail.mockResolvedValue(userFixture({ id: 'user-9', email: EMAIL }));

      await build().ensureBootstrapInvitation();

      expect(repository.findByTokenHash).not.toHaveBeenCalled();
      expect(repository.createBootstrap).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(
        { email: 'owner@barakahstore.org', userId: 'user-9' },
        'Bootstrap not needed: the address already has an account. Remove BOOTSTRAP_SUPER_ADMIN_*',
      );
    });

    it('leaves an open invitation for this token alone', async () => {
      repository.findByTokenHash.mockResolvedValue(invitation());

      await build().ensureBootstrapInvitation();

      expect(repository.findOpenForEmail).not.toHaveBeenCalled();
      expect(repository.createBootstrap).not.toHaveBeenCalled();
      expect(repository.rotateBootstrap).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(
        expect.objectContaining({ invitationId: 'inv-boot' }),
        'Bootstrap invitation is open: take it up at /admin/accept-invitation',
      );
    });

    it.each([
      ['accepted', { status: StaffInvitationStatus.ACCEPTED }],
      ['revoked', { status: StaffInvitationStatus.REVOKED }],
      ['expired', { expiresAt: hourAgo() }],
    ])('refuses to reuse a token whose invitation was %s', async (_label, overrides) => {
      repository.findByTokenHash.mockResolvedValue(invitation(overrides));

      await build().ensureBootstrapInvitation();

      expect(repository.createBootstrap).not.toHaveBeenCalled();
      expect(repository.rotateBootstrap).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ invitationId: 'inv-boot' }),
        'Bootstrap token was already used or has expired: set a new BOOTSTRAP_SUPER_ADMIN_TOKEN',
      );
    });

    it('does not replace an open invitation a staff member sent', async () => {
      repository.findOpenForEmail.mockResolvedValue(
        invitation({ id: 'inv-staff', invitedBy: 'user-1', role: UserRole.OPS }),
      );

      await build().ensureBootstrapInvitation();

      expect(repository.createBootstrap).not.toHaveBeenCalled();
      expect(repository.rotateBootstrap).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        { email: 'owner@barakahstore.org', invitationId: 'inv-staff' },
        'Bootstrap skipped: a staff member already invited this address',
      );
    });
  });

  describe('faults never stop start-up', () => {
    it('stops quietly when the account lookup faults', async () => {
      users.findByEmail.mockResolvedValue(null);

      await expect(build().ensureBootstrapInvitation()).resolves.toBeUndefined();

      expect(repository.createBootstrap).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        { email: 'owner@barakahstore.org' },
        'Bootstrap skipped: could not look up the account',
      );
    });

    it('stops quietly when the token lookup faults', async () => {
      repository.findByTokenHash.mockResolvedValue(null);

      await build().ensureBootstrapInvitation();

      expect(repository.findOpenForEmail).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        { email: 'owner@barakahstore.org' },
        'Bootstrap skipped: could not look up the token',
      );
    });

    it('stops quietly when the open-invitation lookup faults', async () => {
      repository.findOpenForEmail.mockResolvedValue(null);

      await build().ensureBootstrapInvitation();

      expect(repository.createBootstrap).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        { email: 'owner@barakahstore.org' },
        'Bootstrap skipped: could not look up invitations',
      );
    });

    it('reports a failed write', async () => {
      repository.createBootstrap.mockResolvedValue(null);

      await build().ensureBootstrapInvitation();

      expect(logger.error).toHaveBeenCalledWith(
        { email: 'owner@barakahstore.org' },
        'Bootstrap invitation could not be opened',
      );
    });

    it('reports a rotation that matched nothing because the invitation was settled meanwhile', async () => {
      repository.findOpenForEmail.mockResolvedValue(invitation({ tokenHash: 'old-hash' }));
      repository.rotateBootstrap.mockResolvedValue(undefined);

      await build().ensureBootstrapInvitation();

      expect(logger.error).toHaveBeenCalledWith(
        { email: 'owner@barakahstore.org' },
        'Bootstrap invitation could not be opened',
      );
    });

    it('catches a thrown error and logs it without the token', async () => {
      const boom = new Error('connection reset');
      users.findByEmail.mockRejectedValue(boom);

      await expect(build().ensureBootstrapInvitation()).resolves.toBeUndefined();

      expect(logger.error).toHaveBeenCalledWith(
        { err: boom, email: 'owner@barakahstore.org' },
        'Exception occurred in StaffBootstrapService.ensureBootstrapInvitation',
      );
      expect(everythingLogged()).not.toContain(TOKEN);
    });
  });
});
