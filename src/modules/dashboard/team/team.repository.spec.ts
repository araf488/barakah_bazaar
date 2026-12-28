import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { TeamRepository } from './team.repository';

const FROM = new Date('2026-12-21T18:00:00.000Z');
const TO = new Date('2026-12-28T02:30:00.000Z');

// What the queries select is proved against Postgres in test/dashboard-team.e2e-spec.ts.
describe('TeamRepository', () => {
  let prisma: {
    $queryRaw: jest.Mock;
    adminAuditLog: { groupBy: jest.Mock };
    staffInvitation: { count: jest.Mock };
  };
  let logger: jest.Mocked<PinoLogger>;
  let repository: TeamRepository;

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn(),
      adminAuditLog: { groupBy: jest.fn() },
      staffInvitation: { count: jest.fn() },
    };
    logger = createMockLogger();
    repository = new TeamRepository(prisma as unknown as PrismaService, logger);
  });

  it.each([
    ['findTeam', () => repository.findTeam()],
    ['countWork', () => repository.countWork(FROM, TO)],
    ['countMoves', () => repository.countMoves(FROM, TO)],
  ] as const)('%s hands the rows over', async (_method, read) => {
    const rows = [{ id: 'user-1' }];
    prisma.$queryRaw.mockResolvedValue(rows);

    await expect(read()).resolves.toBe(rows);
  });

  it('measureSpeed hands the one row over', async () => {
    const row = { confirmMinutes: 14, dispatchMinutes: null };
    prisma.$queryRaw.mockResolvedValue([row]);

    await expect(repository.measureSpeed(FROM, TO)).resolves.toBe(row);
  });

  it('countActions keys the counts by action, from the first instant up to the last', async () => {
    prisma.adminAuditLog.groupBy.mockResolvedValue([{ action: 'auth.login_failed', _count: 3 }]);

    await expect(
      repository.countActions(['auth.login_failed', 'auth.new_device'], FROM, TO),
    ).resolves.toEqual(new Map([['auth.login_failed', 3]]));
    expect(prisma.adminAuditLog.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          action: { in: ['auth.login_failed', 'auth.new_device'] },
          createdAt: { gte: FROM, lt: TO },
        },
      }),
    );
  });

  it('countOpenInvitations counts what is pending and has not expired', async () => {
    prisma.staffInvitation.count.mockResolvedValue(2);

    await expect(repository.countOpenInvitations(TO)).resolves.toBe(2);
    expect(prisma.staffInvitation.count).toHaveBeenCalledWith({
      where: { status: 'PENDING', expiresAt: { gt: TO } },
    });
  });

  it.each([
    ['findTeam', () => repository.findTeam()],
    ['countWork', () => repository.countWork(FROM, TO)],
    ['measureSpeed', () => repository.measureSpeed(FROM, TO)],
    ['countMoves', () => repository.countMoves(FROM, TO)],
    ['countActions', () => repository.countActions(['auth.login'], FROM, TO)],
    ['countOpenInvitations', () => repository.countOpenInvitations(TO)],
  ] as const)('%s answers null and logs when the read fails', async (_method, read) => {
    const fault = new Error('connection reset');
    prisma.$queryRaw.mockRejectedValue(fault);
    prisma.adminAuditLog.groupBy.mockRejectedValue(fault);
    prisma.staffInvitation.count.mockRejectedValue(fault);

    await expect(read()).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
