import { PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../../../config';
import { PaymentGateway } from '../ports/payment-gateway.port';
import { BkashPaymentGateway } from './bkash-payment.gateway';
import { NoopPaymentGateway } from './noop-payment.gateway';
import { SslcommerzPaymentGateway } from './sslcommerz-payment.gateway';

/**
 * Chooses the payment adapter from `PAYMENT_PROVIDER`.
 *
 * `noop` is the default and refuses every charge, so a fresh clone is fail-closed. `sslcommerz`
 * builds the hosted checkout adapter the shop will use, and `bkash` the direct Tokenized Checkout
 * one; boot validation has already insisted on their credentials in a deployed environment.
 */
export const createPaymentGateway = (
  config: AppConfigService,
  logger: PinoLogger,
): PaymentGateway => {
  const provider = config.get('PAYMENT_PROVIDER', { infer: true });

  if (provider === 'bkash') {
    return new BkashPaymentGateway(config, logger);
  }

  if (provider === 'sslcommerz') {
    return new SslcommerzPaymentGateway(config, logger);
  }

  return new NoopPaymentGateway(logger);
};
