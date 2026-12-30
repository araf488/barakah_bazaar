import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Redirect } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { unwrapOrThrow } from '../../common/types/service-response';
import { AppConfigService } from '../../config';
import { ThrottleBuckets } from '../../config/throttler.config';
import { NotificationReceivedDto } from './dto/hosted-checkout.dto';
import { isRecord } from './gateways/gateway-reply';
import { SslcommerzApi } from './gateways/sslcommerz.api';
import { CallbackResult, HostedCheckoutService } from './hosted-checkout.service';
import { PaymentConstants } from './payment.constants';
import {
  ResultRedirect,
  UNKNOWN_PAYMENT,
  resultRedirect,
  returnedPaymentId,
} from './payment-result';

/**
 * The two addresses SSLCommerz posts a form to: the customer's browser coming back, and its own
 * server's payment notification (IPN).
 *
 * Both bodies are taken as `unknown`, not a DTO: they carry some thirty fields of SSLCommerz's own,
 * which the global validation would refuse, and only the payment's id is read. Neither body is ever
 * logged. Both leave the `writes` bucket for the callback one: a refused return is a customer looking
 * at an error after paying.
 */
@ApiTags('Payments')
@Controller()
export class SslcommerzController {
  constructor(
    private readonly checkout: HostedCheckoutService,
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(SslcommerzController.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * One address for success, failure and cancellation: how the payment ended is asked, never read
   * from the form. A 303, so the browser follows it with a GET and does not post the form again.
   */
  @Public()
  @RateLimit(ThrottleBuckets.PaymentCallback)
  @SkipThrottle({ [ThrottleBuckets.Writes]: true })
  @Post(PaymentConstants.SslcommerzCallbackRoute)
  @Redirect()
  @ApiConsumes(SslcommerzApi.FormMediaType)
  @ApiOperation({ summary: "Where SSLCommerz sends the customer's browser back; always a 303" })
  @ApiResponse({
    status: HttpStatus.SEE_OTHER,
    description: 'Redirect to the storefront result page',
  })
  async callback(@Body() form: unknown): Promise<ResultRedirect> {
    try {
      const id = returnedPaymentId(
        isRecord(form) ? form[SslcommerzApi.Fields.TransactionId] : undefined,
      );

      return this.redirect(
        id === undefined ? UNKNOWN_PAYMENT : await this.checkout.handleCallback(id, undefined),
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in SslcommerzController.callback');
      return this.redirect(UNKNOWN_PAYMENT);
    }
  }

  @Public()
  @RateLimit(ThrottleBuckets.PaymentCallback)
  @SkipThrottle({ [ThrottleBuckets.Writes]: true })
  @Post(PaymentConstants.SslcommerzNotifyRoute)
  @HttpCode(HttpStatus.OK)
  @ApiConsumes(SslcommerzApi.FormMediaType)
  @ApiOperation({ summary: "SSLCommerz's instant payment notification (IPN)" })
  @ApiResponse({ status: HttpStatus.OK, type: NotificationReceivedDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Not signed by SSLCommerz' })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Rate limit exceeded' })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Could not be recorded; worth sending again',
  })
  async notification(@Body() form: unknown): Promise<NotificationReceivedDto> {
    try {
      return unwrapOrThrow(await this.checkout.handleNotification(form));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in SslcommerzController.notification');
      throw error;
    }
  }

  private redirect(result: CallbackResult): ResultRedirect {
    return resultRedirect(
      this.config.get('APP_PUBLIC_BASE_URL', { infer: true }),
      result,
      HttpStatus.SEE_OTHER,
    );
  }
}
