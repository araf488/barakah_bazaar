import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockConfig, createMockLogger } from '../../../test/support/mocks';
import { PaymentOptions } from './payment-options';

describe('PaymentOptions', () => {
  let logger: jest.Mocked<PinoLogger>;

  const under = (provider: string): PaymentOptions =>
    new PaymentOptions(createMockConfig({ PAYMENT_PROVIDER: provider }), logger);

  const unavailable = {
    ok: false,
    status: HttpStatus.CONFLICT,
    message: 'That payment method is not available right now. Choose cash on delivery.',
  };
  const outOfRange = {
    ok: false,
    status: HttpStatus.CONFLICT,
    message: 'Online payment takes orders from 10.00 to 500000.00 taka. Choose cash on delivery.',
  };

  beforeEach(() => {
    logger = createMockLogger();
  });

  it.each(['noop', 'bkash', 'sslcommerz'])(
    'takes cash on delivery of any size under %s',
    (provider) => {
      expect(under(provider).refusalFor('CASH_ON_DELIVERY', 0n)).toBeNull();
      expect(under(provider).refusalFor('CASH_ON_DELIVERY', 900_000_000n)).toBeNull();
    },
  );

  it.each([
    ['bkash', 'BKASH'],
    ['sslcommerz', 'SSLCOMMERZ'],
  ] as const)('takes, under %s, its own method %s', (provider, method) => {
    expect(under(provider).refusalFor(method, 256_000n)).toBeNull();
  });

  it.each([
    ['noop', 'BKASH'],
    ['noop', 'SSLCOMMERZ'],
    ['bkash', 'SSLCOMMERZ'],
    ['sslcommerz', 'BKASH'],
  ] as const)('refuses, under %s, the method %s', (provider, method) => {
    expect(under(provider).refusalFor(method, 256_000n)).toEqual(unavailable);
  });

  it.each([1_000n, 50_000_000n])('takes SSLCommerz for %s poysha, at the edge', (total) => {
    expect(under('sslcommerz').refusalFor('SSLCOMMERZ', total)).toBeNull();
  });

  it.each([0n, 999n, 50_000_001n])('refuses SSLCommerz for %s poysha', (total) => {
    expect(under('sslcommerz').refusalFor('SSLCOMMERZ', total)).toEqual(outOfRange);
  });

  it('puts no limit on bKash, whose limits are not known', () => {
    expect(under('bkash').refusalFor('BKASH', 1n)).toBeNull();
  });

  it('answers 500 and logs when the configuration cannot be read', () => {
    const config = createMockConfig({});
    jest.spyOn(config, 'get').mockImplementation(() => {
      throw new Error('no config');
    });

    const refusal = new PaymentOptions(config, logger).refusalFor('SSLCOMMERZ', 256_000n);

    expect(refusal).toMatchObject({ ok: false, status: HttpStatus.INTERNAL_SERVER_ERROR });
    expect(logger.error).toHaveBeenCalledWith(
      { err: expect.any(Error) as Error, method: 'SSLCOMMERZ' },
      'Exception occurred in PaymentOptions.refusalFor',
    );
  });
});
