import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockConfig, createMockLogger } from '../../../test/support/mocks';
import { MetadataKeys } from '../../common/constants/app.constants';
import { HostedCheckoutService } from './hosted-checkout.service';
import { SslcommerzController } from './sslcommerz.controller';

const PAYMENT_ID = 'BB-20261017-000042-0a1b2c3d4e';
const ORDER_NUMBER = 'BB-20261017-000042';
const RESULT = 'https://shop.example.com/checkout/payment-result';

describe('SslcommerzController', () => {
  let checkout: { handleCallback: jest.Mock; handleNotification: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: SslcommerzController;

  beforeEach(() => {
    checkout = { handleCallback: jest.fn(), handleNotification: jest.fn() };
    logger = createMockLogger();
    controller = new SslcommerzController(
      checkout as unknown as HostedCheckoutService,
      createMockConfig({ APP_PUBLIC_BASE_URL: 'https://shop.example.com' }),
      logger,
    );
  });

  describe('route metadata', () => {
    const { callback, notification } = SslcommerzController.prototype;

    it.each([
      ['the return', callback, 'payments/sslcommerz/callback'],
      ['the notification', notification, 'payments/sslcommerz/ipn'],
    ])('serves %s publicly, in the callback bucket and not the writes one', (_, handler, path) => {
      expect(Reflect.getMetadata('path', handler)).toBe(path);
      expect(Reflect.getMetadata(MetadataKeys.IsPublic, handler)).toBe(true);
      expect(Reflect.getMetadata(MetadataKeys.RateLimitBuckets, handler)).toEqual([
        'payment-callback',
      ]);
      expect(Reflect.getMetadata('THROTTLER:SKIPwrites', handler)).toBe(true);
    });
  });

  describe('callback', () => {
    it.each(['paid', 'failed', 'cancelled', 'pending'])(
      'redirects with a 303 to what the service found: %s',
      async (outcome) => {
        checkout.handleCallback.mockResolvedValue({ outcome, orderNumber: ORDER_NUMBER });

        await expect(controller.callback({ tran_id: PAYMENT_ID })).resolves.toEqual({
          url: `${RESULT}?order=${ORDER_NUMBER}&outcome=${outcome}`,
          statusCode: 303,
        });
      },
    );

    it('hands on the payment id alone, never the status the form claims', async () => {
      checkout.handleCallback.mockResolvedValue({ outcome: 'failed', orderNumber: ORDER_NUMBER });

      await controller.callback({ tran_id: PAYMENT_ID, status: 'VALID', amount: '1.00' });

      expect(checkout.handleCallback).toHaveBeenCalledWith(PAYMENT_ID, undefined);
    });

    it.each([
      ['no body', undefined],
      ['a body that is not a form', 'tran_id=1'],
      ['a form without a payment id', { status: 'VALID' }],
      ['an empty payment id', { tran_id: '' }],
      ['a payment id over 64 characters', { tran_id: 'P'.repeat(65) }],
      ['a payment id given twice', { tran_id: ['A', 'B'] }],
    ])('redirects as failed, without calling the service, for %s', async (_label, form) => {
      await expect(controller.callback(form)).resolves.toEqual({
        url: `${RESULT}?outcome=failed`,
        statusCode: 303,
      });
      expect(checkout.handleCallback).not.toHaveBeenCalled();
    });

    it('redirects as failed, never throws, and does not log the form, when the service throws', async () => {
      checkout.handleCallback.mockRejectedValue(new Error('boom'));

      await expect(
        controller.callback({ tran_id: PAYMENT_ID, card_no: '418117XXXXXX6675' }),
      ).resolves.toEqual({ url: `${RESULT}?outcome=failed`, statusCode: 303 });
      expect(logger.error.mock.calls).toEqual([
        [{ err: expect.any(Error) }, 'Exception occurred in SslcommerzController.callback'],
      ]);
    });
  });

  describe('notification', () => {
    const form = { tran_id: PAYMENT_ID, card_no: '418117XXXXXX6675' };

    it('hands the whole form to the service and says it was received', async () => {
      checkout.handleNotification.mockResolvedValue({ ok: true, data: { received: true } });

      await expect(controller.notification(form)).resolves.toEqual({ received: true });
      expect(checkout.handleNotification).toHaveBeenCalledWith(form);
    });

    it.each([
      [HttpStatus.BAD_REQUEST, 'This payment notification could not be verified.'],
      [HttpStatus.SERVICE_UNAVAILABLE, 'Could not process the payment. Please try again.'],
    ])('passes a refusal through as a %d, and does not log the form', async (status, message) => {
      checkout.handleNotification.mockResolvedValue({ ok: false, status, message });

      await expect(controller.notification(form)).rejects.toMatchObject({ status, message });
      expect(logger.error.mock.calls).toEqual([
        [{ err: expect.any(Error) }, 'Exception occurred in SslcommerzController.notification'],
      ]);
    });
  });
});
