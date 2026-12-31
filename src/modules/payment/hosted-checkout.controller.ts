import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../common/constants/error-messages.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../common/types/service-response';
import { ThrottleBuckets } from '../../config/throttler.config';
import { FindGuestOrderDto } from '../order/dto/guest-order.dto';
import { CheckoutStartedDto, PaymentMethodsDto } from './dto/hosted-checkout.dto';
import { HostedCheckoutService } from './hosted-checkout.service';
import { PaymentConstants } from './payment.constants';

/**
 * Paying online, customer side: which payment methods checkout may offer, and starting a payment
 * with whichever provider is configured. Where a provider sends the customer back to is that
 * provider's own controller.
 */
@ApiTags('Payments')
@Controller()
export class HostedCheckoutController {
  constructor(
    private readonly checkout: HostedCheckoutService,
    @InjectPinoLogger(HostedCheckoutController.name) private readonly logger: PinoLogger,
  ) {}

  @Public()
  @Get(PaymentConstants.MethodsRoute)
  @ApiOperation({ summary: 'Payment methods checkout may offer right now' })
  @ApiResponse({ status: HttpStatus.OK, type: PaymentMethodsDto })
  methods(): PaymentMethodsDto {
    try {
      return unwrapOrThrow(this.checkout.availableMethods());
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in HostedCheckoutController.methods');
      throw error;
    }
  }

  @Post(PaymentConstants.StartRoute)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start an online payment for one of my orders' })
  @ApiResponse({ status: HttpStatus.CREATED, type: CheckoutStartedDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'Not signed in' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Not my order' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'Not payable, already paid, already with the rider, the payment window has closed, an amount the provider does not take, or the order reached its payment attempt limit',
  })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Rate limit exceeded' })
  @ApiResponse({
    status: HttpStatus.BAD_GATEWAY,
    description: 'The provider could not start the payment',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Online payment is not available',
  })
  async start(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CheckoutStartedDto> {
    try {
      return unwrapOrThrow(await this.checkout.start(HostedCheckoutController.require(user), id));
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in HostedCheckoutController.start',
      );
      throw error;
    }
  }

  @Public()
  @Post(PaymentConstants.GuestStartRoute)
  @RateLimit(ThrottleBuckets.AuthIp, ThrottleBuckets.AuthPhone)
  @ApiOperation({ summary: 'Start an online payment for an order placed without an account' })
  @ApiResponse({ status: HttpStatus.CREATED, type: CheckoutStartedDto })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'The order number and the phone number do not belong together',
  })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'As for starting one of my orders' })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Rate limit exceeded' })
  async startForGuest(@Body() dto: FindGuestOrderDto): Promise<CheckoutStartedDto> {
    try {
      return unwrapOrThrow(await this.checkout.startForGuest(dto));
    } catch (error) {
      this.logger.error(
        { err: error, orderNumber: dto.orderNumber },
        'Exception occurred in HostedCheckoutController.startForGuest',
      );
      throw error;
    }
  }

  private static require(user: AuthenticatedUser | undefined): AuthenticatedUser {
    if (!user) {
      throw new UnauthorizedException(ErrorMessages.MissingAccessToken);
    }
    return user;
  }
}
