import { HttpStatus, UnauthorizedException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { MetadataKeys } from '../../common/constants/app.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { HostedCheckoutController } from './hosted-checkout.controller';
import { HostedCheckoutService } from './hosted-checkout.service';

const customer: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.CUSTOMER,
};

const ORDER_ID = '7f2c1f0e-3f6a-4b2e-9d5a-0c1f6d1a2b3c';

/** The statuses Swagger documents for a route handler, ascending. */
const documentedStatuses = (handler: object): number[] =>
  Object.keys(
    (Reflect.getMetadata('swagger/apiResponse', handler) ?? {}) as Record<string, unknown>,
  )
    .map(Number)
    .sort((a, b) => a - b);

describe('HostedCheckoutController', () => {
  let checkout: { start: jest.Mock; startForGuest: jest.Mock; availableMethods: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: HostedCheckoutController;

  beforeEach(() => {
    checkout = { start: jest.fn(), startForGuest: jest.fn(), availableMethods: jest.fn() };
    logger = createMockLogger();
    controller = new HostedCheckoutController(checkout as unknown as HostedCheckoutService, logger);
  });

  describe('swagger contract (M-11)', () => {
    it('documents 401 and 429 on start beside its other statuses', () => {
      expect(documentedStatuses(HostedCheckoutController.prototype.start)).toEqual([
        201, 401, 404, 409, 429, 502, 503,
      ]);
    });
  });

  describe('methods', () => {
    it('answers the methods the service says checkout may offer', () => {
      const offered = { methods: ['CASH_ON_DELIVERY'] };
      checkout.availableMethods.mockReturnValue({ ok: true, data: offered });

      expect(controller.methods()).toBe(offered);
    });

    it('passes a service failure through as its HTTP status and logs it', () => {
      checkout.availableMethods.mockReturnValue({
        ok: false,
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Something went wrong on our end. Please try again.',
      });

      expect(() => controller.methods()).toThrow(
        expect.objectContaining({
          status: 500,
          message: 'Something went wrong on our end. Please try again.',
        }),
      );
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('start', () => {
    it('hands the signed-in customer and the order to the service and returns what it answers', async () => {
      const started = { redirectUrl: 'https://pay.example/1', expiresInSeconds: 900 };
      checkout.start.mockResolvedValue({ ok: true, data: started });

      await expect(controller.start(customer, ORDER_ID)).resolves.toBe(started);
      expect(checkout.start).toHaveBeenCalledWith(customer, ORDER_ID);
    });

    it('passes a service refusal through as its HTTP status and message', async () => {
      checkout.start.mockResolvedValue({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'This order can no longer be paid.',
      });

      await expect(controller.start(customer, ORDER_ID)).rejects.toMatchObject({
        status: 409,
        message: 'This order can no longer be paid.',
      });
    });

    it('rejects a request with no signed-in user without calling the service', async () => {
      await expect(controller.start(undefined, ORDER_ID)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(checkout.start).not.toHaveBeenCalled();
    });

    it('logs and rethrows an unexpected failure', async () => {
      checkout.start.mockRejectedValue(new Error('boom'));

      await expect(controller.start(customer, ORDER_ID)).rejects.toThrow('boom');
      expect(logger.error).toHaveBeenCalled();
    });
  });

  describe('startForGuest', () => {
    const wanted = { orderNumber: 'BB-1', phone: '01712345678' };

    it('hands over what the guest knows and answers where to pay', async () => {
      const started = { redirectUrl: 'https://pay.example/1', expiresInSeconds: 900 };
      checkout.startForGuest.mockResolvedValue({ ok: true, data: started });

      await expect(controller.startForGuest(wanted)).resolves.toBe(started);
      expect(checkout.startForGuest).toHaveBeenCalledWith(wanted);
    });

    it('needs no sign-in', () => {
      expect(
        Reflect.getMetadata(
          MetadataKeys.IsPublic,
          HostedCheckoutController.prototype.startForGuest,
        ),
      ).toBe(true);
    });

    it('passes a refusal through as its status, logged without the phone number', async () => {
      checkout.startForGuest.mockResolvedValue({ ok: false, status: 404, message: 'No order' });

      await expect(controller.startForGuest(wanted)).rejects.toMatchObject({ status: 404 });
      expect(JSON.stringify(logger.error.mock.calls)).not.toContain('01712345678');
    });
  });

  describe('route metadata', () => {
    const metadata = (key: string, handler: object): unknown => Reflect.getMetadata(key, handler);

    it('makes the methods route public, since checkout asks before any payment starts', () => {
      expect(metadata(MetadataKeys.IsPublic, HostedCheckoutController.prototype.methods)).toBe(
        true,
      );
      expect(Reflect.getMetadata('path', HostedCheckoutController.prototype.methods)).toBe(
        'payments/methods',
      );
    });

    it('keeps the start route behind sign-in', () => {
      expect(
        metadata(MetadataKeys.IsPublic, HostedCheckoutController.prototype.start),
      ).toBeUndefined();
    });

    it('does not opt the start route into an extra bucket, leaving the writes baseline', () => {
      expect(
        metadata(MetadataKeys.RateLimitBuckets, HostedCheckoutController.prototype.start),
      ).toBeUndefined();
    });

    it('serves the start route under the order, naming no provider', () => {
      expect(Reflect.getMetadata('path', HostedCheckoutController.prototype.start)).toBe(
        'orders/:id/payments',
      );
    });
  });
});
