import { Controller, Get, HttpStatus, Inject, Query, Redirect } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { AppConfigService } from '../../config';
import { ThrottleBuckets } from '../../config/throttler.config';
import { CallbackResult, HostedCheckoutService } from './hosted-checkout.service';
import { PaymentConstants } from './payment.constants';
import {
  ResultRedirect,
  UNKNOWN_PAYMENT,
  resultRedirect,
  returnedPaymentId,
} from './payment-result';

/**
 * Where bKash sends the customer's browser back to.
 *
 * It is a browser navigation, so it never answers an error page: whatever happens it is a 302 to
 * the storefront result page, and the query string only picks which bKash call to make. The
 * outcome always comes from bKash and the ledger, never from the URL.
 */
@ApiTags('Payments')
@Controller()
export class BkashController {
  constructor(
    private readonly checkout: HostedCheckoutService,
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(BkashController.name) private readonly logger: PinoLogger,
  ) {}

  @Public()
  @RateLimit(ThrottleBuckets.PaymentCallback)
  @Get(PaymentConstants.BkashCallbackRoute)
  @Redirect()
  @ApiOperation({ summary: "Where bKash sends the customer's browser back; always a 302" })
  @ApiQuery({ name: 'paymentID', required: true, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiResponse({ status: HttpStatus.FOUND, description: 'Redirect to the storefront result page' })
  async callback(
    @Query('paymentID') paymentId: unknown,
    @Query('status') status: unknown,
  ): Promise<ResultRedirect> {
    try {
      const id = returnedPaymentId(paymentId);
      if (id === undefined) {
        return this.redirect(UNKNOWN_PAYMENT);
      }

      return this.redirect(
        await this.checkout.handleCallback(id, typeof status === 'string' ? status : undefined),
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in BkashController.callback');
      return this.redirect(UNKNOWN_PAYMENT);
    }
  }

  private redirect(result: CallbackResult): ResultRedirect {
    return resultRedirect(
      this.config.get('APP_PUBLIC_BASE_URL', { infer: true }),
      result,
      HttpStatus.FOUND,
    );
  }
}
