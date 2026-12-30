import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages, formatMessage } from '../../common/constants/error-messages.constants';
import { Money } from '../../common/money/money';
import { ServiceResponse, serviceFail } from '../../common/types/service-response';
import { AppConfigService } from '../../config';
import { PaymentMethod } from '../../infra/prisma/prisma-client';
import { HOSTED_PAYMENTS, hostedMethodFor, isHostedMethod } from '../payment/hosted-payment';
import { OrderMessages } from './order.constants';

/** Which payment methods an order may be placed with, given the provider that is switched on. */
@Injectable()
export class PaymentOptions {
  constructor(
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(PaymentOptions.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Why an order of this size cannot be placed with this method, or null when it can. Checked here
   * and not only on the checkout page: an order nobody can pay would hold stock for nothing.
   */
  refusalFor(method: PaymentMethod, totalPoysha: bigint): ServiceResponse<never> | null {
    try {
      if (!isHostedMethod(method)) {
        return null;
      }

      if (hostedMethodFor(this.config.get('PAYMENT_PROVIDER', { infer: true })) !== method) {
        return serviceFail(HttpStatus.CONFLICT, OrderMessages.PaymentMethodUnavailable);
      }

      const range = HOSTED_PAYMENTS[method].amountRange;
      if (range && (totalPoysha < range.minPoysha || totalPoysha > range.maxPoysha)) {
        return serviceFail(
          HttpStatus.CONFLICT,
          formatMessage(
            OrderMessages.OnlineAmountOutOfRangeTemplate,
            Money.toDecimalString(range.minPoysha),
            Money.toDecimalString(range.maxPoysha),
          ),
        );
      }

      return null;
    } catch (error) {
      this.logger.error({ err: error, method }, 'Exception occurred in PaymentOptions.refusalFor');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }
}
