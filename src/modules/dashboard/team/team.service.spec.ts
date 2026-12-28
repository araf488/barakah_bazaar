import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { TeamRepository } from './team.repository';
import { TeamService } from './team.service';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');
const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * 60_000);
const IDLE = { orders: 0, payments: 0, catalog: 0, promotions: 0, reviews: 0, stock: 0, other: 0 };

describe('TeamService', () => {
  let repository: {
    findTeam: jest.Mock;
    countWork: jest.Mock;
    measureSpeed: jest.Mock;
    countMoves: jest.Mock;
    countActions: jest.Mock;
    countOpenInvitations: jest.Mock;
  };
  let logger: jest.Mocked<PinoLogger>;
  let service: TeamService;

  const person = (overrides = {}): object => ({
    id: 'user-1',
    name: 'Rahim Uddin',
    role: 'OPS',
    mfaEnabled: true,
    liveAt: null,
    lastActiveAt: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    repository = {
      findTeam: jest.fn().mockResolvedValue([person()]),
      countWork: jest.fn().mockResolvedValue([]),
      measureSpeed: jest.fn().mockResolvedValue({ confirmMinutes: null, dispatchMinutes: null }),
      countMoves: jest.fn().mockResolvedValue([]),
      countActions: jest.fn().mockResolvedValue(new Map()),
      countOpenInvitations: jest.fn().mockResolvedValue(0),
    };
    logger = createMockLogger();
    service = new TeamService(repository as unknown as TeamRepository, logger);
  });
  afterEach(() => jest.useRealTimers());

  it('gives zeros, and no median, for a team that has done nothing', async () => {
    await expect(service.getStaff('30d')).resolves.toEqual({
      ok: true,
      data: {
        period: expect.objectContaining({ range: '30d' }),
        team: [
          {
            id: 'user-1',
            name: 'Rahim Uddin',
            role: 'OPS',
            mfaEnabled: true,
            activeNow: false,
            lastActiveAt: null,
            today: IDLE,
          },
        ],
        speed: { confirmMinutes: null, dispatchMinutes: null, perStaff: [] },
        security: {
          failedSignIns: 0,
          failedMfa: 0,
          newDevices: 0,
          mfaTurnedOff: 0,
          settingsChanged: 0,
          openInvitations: 0,
        },
      },
    });
  });

  it('reads each part over its own stretch of time', async () => {
    await service.getStaff('30d');

    const dhakaMidnight = new Date('2026-12-27T18:00:00.000Z');
    const thirtyDays = new Date('2026-11-28T18:00:00.000Z');
    expect(repository.countWork).toHaveBeenCalledWith(dhakaMidnight, NOW);
    expect(repository.measureSpeed).toHaveBeenCalledWith(thirtyDays, NOW);
    expect(repository.countMoves).toHaveBeenCalledWith(thirtyDays, NOW);
    expect(repository.countActions).toHaveBeenCalledWith(
      expect.any(Array),
      new Date('2026-12-21T18:00:00.000Z'),
      NOW,
    );
    expect(repository.countOpenInvitations).toHaveBeenCalledWith(NOW);
  });

  it.each([
    ['used just now', 0, true],
    ['used ten minutes ago', 10, true],
    ['used longer ago', 10.1, false],
  ])('a live session %s: active now is %3$s', async (_case, minutes, activeNow) => {
    const at = minutesAgo(minutes);
    repository.findTeam.mockResolvedValue([person({ liveAt: at, lastActiveAt: at })]);

    await expect(service.getStaff('7d')).resolves.toMatchObject({
      data: { team: [{ activeNow, lastActiveAt: at.toISOString() }] },
    });
  });

  it('does not call someone active who has just signed out', async () => {
    repository.findTeam.mockResolvedValue([person({ lastActiveAt: minutesAgo(1) })]);

    await expect(service.getStaff('7d')).resolves.toMatchObject({
      data: { team: [{ activeNow: false, lastActiveAt: '2026-12-28T02:29:00.000Z' }] },
    });
  });

  it('files each person’s work under its kind', async () => {
    repository.findTeam.mockResolvedValue([person(), person({ id: 'user-2' })]);
    const audit = (action: string, count: number): object => ({
      actorId: 'user-1',
      source: 'audit',
      action,
      count,
    });
    repository.countWork.mockResolvedValue([
      audit('payment.cash_collected', 1),
      audit('payment.refunded', 2),
      audit('product.updated', 4),
      audit('promotion.created', 5),
      audit('review.published', 6),
      audit('warehouse.updated', 7),
      audit('staff.invited', 8),
      audit('something.unheard_of', 9),
      { actorId: 'user-1', source: 'order', action: 'order', count: 10 },
      { actorId: 'user-1', source: 'stock', action: 'stock', count: 11 },
      { actorId: 'user-2', source: 'order', action: 'order', count: 12 },
      { actorId: 'user-gone', source: 'order', action: 'order', count: 13 },
    ]);

    await expect(service.getStaff('7d')).resolves.toMatchObject({
      data: {
        team: [
          {
            today: {
              orders: 10,
              payments: 3,
              catalog: 4,
              promotions: 5,
              reviews: 6,
              stock: 18,
              other: 17,
            },
          },
          { today: { ...IDLE, orders: 12 } },
        ],
      },
    });
  });

  it('gives the medians in whole minutes', async () => {
    const perStaff = [{ id: 'user-1', name: 'Rahim Uddin', confirmed: 3, dispatched: 2 }];
    repository.measureSpeed.mockResolvedValue({ confirmMinutes: 14.5, dispatchMinutes: 0.2 });
    repository.countMoves.mockResolvedValue(perStaff);

    await expect(service.getStaff('7d')).resolves.toMatchObject({
      data: { speed: { confirmMinutes: 15, dispatchMinutes: 0, perStaff } },
    });
  });

  it('names each security count after what it counts', async () => {
    repository.countOpenInvitations.mockResolvedValue(6);
    repository.countActions.mockResolvedValue(
      new Map([
        ['auth.login_failed', 1],
        ['auth.mfa_failed', 2],
        ['auth.new_device', 3],
        ['auth.staff_mfa_disabled', 4],
        ['auth.settings_updated', 5],
        ['auth.staff_mfa_enabled', 10],
      ]),
    );

    await expect(service.getStaff('7d')).resolves.toMatchObject({
      data: {
        security: {
          failedSignIns: 1,
          failedMfa: 2,
          newDevices: 3,
          mfaTurnedOff: 4,
          settingsChanged: 15,
          openInvitations: 6,
        },
      },
    });
    expect(repository.countActions.mock.calls[0][0]).toEqual([
      'auth.login_failed',
      'auth.mfa_failed',
      'auth.new_device',
      'auth.staff_mfa_disabled',
      'auth.staff_mfa_enabled',
      'auth.settings_updated',
    ]);
  });

  it.each([
    'findTeam',
    'countWork',
    'measureSpeed',
    'countMoves',
    'countActions',
    'countOpenInvitations',
  ] as const)('answers 503 when %s could not be read', async (method) => {
    repository[method].mockResolvedValue(null);

    await expect(service.getStaff('7d')).resolves.toEqual({
      ok: false,
      status: 503,
      message: 'Could not load this part of the dashboard. Please try again.',
    });
  });

  it('turns an unexpected fault into a logged 500', async () => {
    repository.findTeam.mockRejectedValue(new Error('boom'));

    await expect(service.getStaff('7d')).resolves.toEqual({
      ok: false,
      status: 500,
      message: 'Something went wrong on our end. Please try again.',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
