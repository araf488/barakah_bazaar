import { HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { MetadataKeys } from '../../../common/constants/app.constants';
import { ActivityService } from './activity.service';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';

describe('TeamController', () => {
  let team: { getStaff: jest.Mock };
  let activity: { getFeed: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: TeamController;

  beforeEach(() => {
    team = { getStaff: jest.fn() };
    activity = { getFeed: jest.fn() };
    logger = createMockLogger();
    controller = new TeamController(
      team as unknown as TeamService,
      activity as unknown as ActivityService,
      logger,
    );
  });

  it.each(['getStaff', 'getFeed'] as const)('%s is for the owner only', (route) => {
    expect(new Reflector().get(MetadataKeys.Roles, TeamController.prototype[route])).toEqual([
      'SUPER_ADMIN',
    ]);
  });

  it('answers with the staff over the range asked for', async () => {
    const data = { team: [] };
    team.getStaff.mockResolvedValue({ ok: true, data });

    await expect(controller.getStaff({ range: '7d' })).resolves.toBe(data);
    expect(team.getStaff).toHaveBeenCalledWith('7d');
  });

  it('answers with the page of the feed asked for', async () => {
    const data = { items: [], nextCursor: null };
    const query = { limit: 10, kind: 'orders' } as const;
    activity.getFeed.mockResolvedValue({ ok: true, data });

    await expect(controller.getFeed(query)).resolves.toBe(data);
    expect(activity.getFeed).toHaveBeenCalledWith(query);
  });

  it.each([
    ['getStaff', () => team.getStaff, () => controller.getStaff({ range: '7d' })],
    ['getFeed', () => activity.getFeed, () => controller.getFeed({ limit: 30 })],
  ] as const)('%s passes a failure on with its status', async (_route, mock, call) => {
    mock().mockResolvedValue({ ok: false, status: 503, message: 'Try again.' });

    const thrown = await call().catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(HttpException);
    expect((thrown as HttpException).getStatus()).toBe(503);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
