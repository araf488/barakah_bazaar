import { HttpException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PinoLogger } from 'nestjs-pino';
import { MetadataKeys } from '../../common/constants/app.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { UpdateStaffProfileDto } from './dto/staff-profile.dto';
import { StaffProfileController } from './staff-profile.controller';
import { StaffProfileService } from './staff-profile.service';

const staff: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-1',
  email: 'rahim@barakahbazaar.com.bd',
  role: UserRole.SUPPORT,
};
const BODY = { fullName: 'Rahim Khan', phone: '01712345678' };

describe('StaffProfileController', () => {
  let service: { update: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: StaffProfileController;

  beforeEach(() => {
    service = { update: jest.fn() };
    logger = createMockLogger();
    controller = new StaffProfileController(service as unknown as StaffProfileService, logger);
  });

  it('is open to every staff role, and to no customer', () => {
    const roles = new Reflector().get<string[]>(MetadataKeys.Roles, StaffProfileController);

    expect([...roles].sort((a, b) => a.localeCompare(b))).toEqual([
      'MARKETING',
      'OPS',
      'SUPER_ADMIN',
      'SUPPORT',
      'WAREHOUSE',
    ]);
  });

  it('answers with the saved profile', async () => {
    const profile = { id: 'user-1', fullName: 'Rahim Khan' };
    service.update.mockResolvedValue({ ok: true, data: profile });

    await expect(controller.update(staff, BODY)).resolves.toEqual(profile);
    expect(service.update).toHaveBeenCalledWith(staff, BODY);
  });

  it('refuses a request without a verified caller', async () => {
    await expect(controller.update(undefined, BODY)).rejects.toThrow(UnauthorizedException);
    expect(service.update).not.toHaveBeenCalled();
  });

  it('passes a refusal through as the HTTP error it describes, and logs it', async () => {
    service.update.mockResolvedValue({
      ok: false,
      status: 409,
      message: 'This number is already linked to another account.',
    });

    await expect(controller.update(staff, BODY)).rejects.toMatchObject({
      status: 409,
      message: 'This number is already linked to another account.',
    });
    expect(logger.error).toHaveBeenCalledWith(
      { err: expect.any(HttpException) },
      'Exception occurred in StaffProfileController.update',
    );
  });
});

describe('UpdateStaffProfileDto', () => {
  const errorsOf = async (body: Record<string, unknown>): Promise<string[]> =>
    (await validate(plainToInstance(UpdateStaffProfileDto, body))).map(({ property }) => property);

  it.each([
    ['a local number', { fullName: 'রহিম উদ্দিন', phone: '01712345678' }],
    ['a +880 number', { fullName: 'Rahim', phone: '+8801712345678' }],
    ['no phone', { fullName: 'Rahim', phone: null }],
  ])('accepts %s', async (_label, body) => {
    await expect(errorsOf(body)).resolves.toEqual([]);
  });

  it('trims both', () => {
    expect(
      plainToInstance(UpdateStaffProfileDto, { fullName: ' Rahim ', phone: ' 01712345678 ' }),
    ).toEqual({ fullName: 'Rahim', phone: '01712345678' });
  });

  it.each([
    ['an empty name', { fullName: '', phone: null }, ['fullName']],
    ['a null name', { fullName: null, phone: null }, ['fullName']],
    ['no name', { phone: null }, ['fullName']],
    ['a name of 121 letters', { fullName: 'a'.repeat(121), phone: null }, ['fullName']],
    ['an empty phone', { fullName: 'Rahim', phone: '' }, ['phone']],
    ['no phone field', { fullName: 'Rahim' }, ['phone']],
    ['a foreign number', { fullName: 'Rahim', phone: '+14155550100' }, ['phone']],
    ['a number that is not text', { fullName: 'Rahim', phone: 1712345678 }, ['phone']],
    ['an empty body', {}, ['fullName', 'phone']],
  ])('refuses %s', async (_label, body, fields) => {
    await expect(errorsOf(body)).resolves.toEqual(fields);
  });
});
