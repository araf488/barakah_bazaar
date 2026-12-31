import { HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { MetadataKeys } from '../../common/constants/app.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PromotionType, UserRole } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { AuthService } from '../auth/auth.service';
import { AdminPromotionService } from './admin-promotion.service';
import { AdminPromotionController, PromotionController } from './promotion.controller';
import { PromotionService } from './promotion.service';

const customer: AuthenticatedUser = {
  userId: 'sub-1',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.CUSTOMER,
};
const marketer: AuthenticatedUser = {
  userId: 'sub-2',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.MARKETING,
};

describe('PromotionController', () => {
  let promotions: { apply: jest.Mock; listAnnounced: jest.Mock };
  let authService: { resolveActiveUserId: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: PromotionController;

  beforeEach(() => {
    promotions = { apply: jest.fn(), listAnnounced: jest.fn() };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    controller = new PromotionController(
      promotions as unknown as PromotionService,
      authService as unknown as AuthService,
      logger,
    );
  });

  it('lists the codes shown to everyone, without a sign-in', async () => {
    promotions.listAnnounced.mockResolvedValue({ ok: true, data: [{ code: 'EID25' }] });

    await expect(controller.listAnnounced()).resolves.toEqual([{ code: 'EID25' }]);

    const isPublic = (handler: unknown) =>
      new Reflector().get<boolean>(MetadataKeys.IsPublic, handler as () => void);
    expect(isPublic(PromotionController.prototype.listAnnounced)).toBe(true);
    expect(isPublic(PromotionController.prototype.preview)).toBeUndefined();
  });

  it('passes on that the codes could not be read', async () => {
    promotions.listAnnounced.mockResolvedValue({
      ok: false,
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: 'Could not load the promo codes. Please try again.',
    });

    await expect(controller.listAnnounced()).rejects.toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('previews against the caller, since the per-customer limit is part of the answer', async () => {
    promotions.apply.mockResolvedValue({
      ok: true,
      data: {
        promotion: { code: 'EID25', nameEn: 'Eid 25%', nameBn: null },
        discountPoysha: 25000n,
      },
    });

    await controller.preview(customer, { code: 'EID25', subtotalPoysha: 100000 });

    expect(promotions.apply).toHaveBeenCalledWith('EID25', {
      subtotalPoysha: 100000n,
      deliveryFeePoysha: 0n,
      userId: 'user-1',
    });
  });

  it('returns only what this basket saves, not the promotion terms', async () => {
    promotions.apply.mockResolvedValue({
      ok: true,
      data: {
        promotion: {
          code: 'EID25',
          nameEn: 'Eid 25%',
          nameBn: null,
          usageLimit: 100,
          minSubtotalPoysha: 5000n,
        },
        discountPoysha: 25000n,
      },
    });

    const result = await controller.preview(customer, {
      code: 'EID25',
      subtotalPoysha: 100000,
    });

    expect(result).toEqual({
      code: 'EID25',
      nameEn: 'Eid 25%',
      nameBn: null,
      discountPoysha: 25000,
    });
  });

  it('passes the delivery fee through for free-delivery codes', async () => {
    promotions.apply.mockResolvedValue({
      ok: true,
      data: { promotion: { code: 'F', nameEn: 'F', nameBn: null }, discountPoysha: 6000n },
    });

    await controller.preview(customer, {
      code: 'FREESHIP',
      subtotalPoysha: 100000,
      deliveryFeePoysha: 6000,
    });

    expect(promotions.apply.mock.calls[0][1].deliveryFeePoysha).toBe(6000n);
  });

  it('turns an invalid code into a 404', async () => {
    promotions.apply.mockResolvedValue({
      ok: false,
      status: HttpStatus.NOT_FOUND,
      message: 'That promo code is not valid.',
    });

    await expect(
      controller.preview(customer, { code: 'NOPE', subtotalPoysha: 100000 }),
    ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
  });
});

describe('AdminPromotionController', () => {
  let promotions: { list: jest.Mock; get: jest.Mock; create: jest.Mock; update: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: AdminPromotionController;

  beforeEach(() => {
    promotions = { list: jest.fn(), get: jest.fn(), create: jest.fn(), update: jest.fn() };
    logger = createMockLogger();
    controller = new AdminPromotionController(
      promotions as unknown as AdminPromotionService,
      logger,
    );
  });

  it('restricts campaign management to super admins and marketing', () => {
    expect(new Reflector().get(MetadataKeys.Roles, AdminPromotionController)).toEqual([
      UserRole.SUPER_ADMIN,
      UserRole.MARKETING,
    ]);
  });

  it('leaves preview open to any signed-in customer', () => {
    expect(new Reflector().get(MetadataKeys.Roles, PromotionController)).toBeUndefined();
  });

  it('defaults paging when no query is given', async () => {
    promotions.list.mockResolvedValue({ ok: true, data: { items: [] } });

    await controller.list();

    expect(promotions.list).toHaveBeenCalledWith(1, 50);
  });

  it('ignores a non-numeric page rather than producing NaN', async () => {
    promotions.list.mockResolvedValue({ ok: true, data: { items: [] } });

    await controller.list('abc', 'xyz');

    expect(promotions.list).toHaveBeenCalledWith(1, 50);
  });

  it('returns one promotion for editing', async () => {
    promotions.get.mockResolvedValue({ ok: true, data: { id: 'promo-1', code: 'EID25' } });

    await expect(controller.get('promo-1')).resolves.toEqual({ id: 'promo-1', code: 'EID25' });
    expect(promotions.get).toHaveBeenCalledWith('promo-1');
  });

  it('turns a missing promotion into a 404', async () => {
    promotions.get.mockResolvedValue({
      ok: false,
      status: HttpStatus.NOT_FOUND,
      message: 'Promotion was not found.',
    });

    await expect(controller.get('missing')).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
  });

  it('passes the actor through when creating', async () => {
    promotions.create.mockResolvedValue({ ok: true, data: { id: 'promo-1' } });
    const body = {
      code: 'EID25',
      nameEn: 'Eid',
      type: PromotionType.PERCENTAGE,
      value: 25,
      startsAt: '2026-09-01T00:00:00.000Z',
    };

    await controller.create(marketer, body);

    expect(promotions.create).toHaveBeenCalledWith(marketer, body);
  });

  it('turns a duplicate code into a 409', async () => {
    promotions.create.mockResolvedValue({
      ok: false,
      status: HttpStatus.CONFLICT,
      message: 'That promo code already exists.',
    });

    await expect(
      controller.create(marketer, {
        code: 'EID25',
        nameEn: 'Eid',
        type: PromotionType.PERCENTAGE,
        value: 25,
        startsAt: '2026-09-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(HttpException);
  });
});
