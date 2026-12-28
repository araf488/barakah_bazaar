import { HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { MetadataKeys } from '../../../common/constants/app.constants';
import { AuthenticatedUser } from '../../../common/types/authenticated-user';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { TodayController } from './today.controller';
import { TodayService } from './today.service';

const staff: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-1',
  email: 'support@barakahbazaar.com.bd',
  role: UserRole.SUPPORT,
};

describe('TodayController', () => {
  let service: {
    getToday: jest.Mock;
    getProblems: jest.Mock;
    getStock: jest.Mock;
    getReviews: jest.Mock;
  };
  let logger: jest.Mocked<PinoLogger>;
  let controller: TodayController;

  beforeEach(() => {
    service = {
      getToday: jest.fn(),
      getProblems: jest.fn(),
      getStock: jest.fn(),
      getReviews: jest.fn(),
    };
    logger = createMockLogger();
    controller = new TodayController(service as unknown as TodayService, logger);
  });

  it.each([
    ['getToday', ['SUPER_ADMIN', 'OPS', 'WAREHOUSE']],
    ['getProblems', ['SUPER_ADMIN', 'OPS', 'SUPPORT']],
    ['getStock', ['SUPER_ADMIN', 'WAREHOUSE']],
    ['getReviews', ['SUPER_ADMIN', 'MARKETING']],
  ] as const)('%s is for %j', (method, roles) => {
    expect(new Reflector().get(MetadataKeys.Roles, TodayController.prototype[method])).toEqual(
      roles,
    );
  });

  it.each(['getToday', 'getProblems', 'getStock', 'getReviews'] as const)(
    '%s returns the section, and turns a failure into its status, logged',
    async (method) => {
      const data = { section: method };
      service[method].mockResolvedValueOnce({ ok: true, data });
      await expect(controller[method](staff)).resolves.toBe(data);

      service[method].mockResolvedValueOnce({
        ok: false,
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Could not load this part of the dashboard. Please try again.',
      });
      await expect(controller[method](staff)).rejects.toThrow(HttpException);
      expect(logger.error).toHaveBeenCalledTimes(1);
    },
  );

  it('passes the caller’s role on, since support sees fewer problems', async () => {
    service.getProblems.mockResolvedValue({ ok: true, data: {} });

    await controller.getProblems(staff);

    expect(service.getProblems).toHaveBeenCalledWith('SUPPORT');
  });
});
