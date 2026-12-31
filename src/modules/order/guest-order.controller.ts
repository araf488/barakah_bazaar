import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { unwrapOrThrow } from '../../common/types/service-response';
import { ThrottleBuckets } from '../../config/throttler.config';
import { DeliveryMapper } from '../delivery/delivery.mapper';
import { DeliveryQuoteDto } from '../delivery/dto/delivery.dto';
import { SlotOccurrenceDto } from '../delivery/dto/slot.dto';
import {
  FindGuestOrderDto,
  GuestDeliveryDto,
  GuestOrderDto,
  PlaceGuestOrderDto,
} from './dto/guest-order.dto';
import { GuestOrderService } from './guest-order.service';
import { OrderConstants } from './order.constants';

/**
 * Ordering without an account.
 *
 * Every route is public, and every one is a POST: a basket or a phone number has no place in an
 * address that ends up in logs. Placing an order is limited by caller and by phone number, and
 * finding one by phone number, since the number is half of what opens an order.
 */
@ApiTags('Guest orders')
@Public()
@Controller(OrderConstants.GuestRouteBase)
export class GuestOrderController {
  constructor(
    private readonly guestOrders: GuestOrderService,
    @InjectPinoLogger(GuestOrderController.name) private readonly logger: PinoLogger,
  ) {}

  @Post()
  @RateLimit(ThrottleBuckets.AuthIp, ThrottleBuckets.AuthPhone)
  @ApiOperation({ summary: 'Place an order without an account' })
  @ApiResponse({ status: HttpStatus.CREATED, type: GuestOrderDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Missing details, or no such place' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Price change, stock, a cash order too large, or too many for this phone number',
  })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Rate limit exceeded' })
  async place(@Body() dto: PlaceGuestOrderDto): Promise<GuestOrderDto> {
    try {
      return unwrapOrThrow(await this.guestOrders.place(dto));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in GuestOrderController.place');
      throw error;
    }
  }

  @Post(OrderConstants.GuestQuoteRoute)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The delivery fee for a basket and a place' })
  @ApiResponse({ status: HttpStatus.OK, type: DeliveryQuoteDto })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Something is no longer sold' })
  async quote(@Body() dto: GuestDeliveryDto): Promise<DeliveryQuoteDto> {
    try {
      return unwrapOrThrow(await this.guestOrders.quote(dto));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in GuestOrderController.quote');
      throw error;
    }
  }

  @Post(OrderConstants.GuestSlotsRoute)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delivery windows for a basket and a place' })
  @ApiResponse({ status: HttpStatus.OK, type: [SlotOccurrenceDto] })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'No hub can serve it there' })
  async deliverySlots(@Body() dto: GuestDeliveryDto): Promise<SlotOccurrenceDto[]> {
    try {
      const occurrences = unwrapOrThrow(await this.guestOrders.listDeliverySlots(dto));
      return occurrences.map((occurrence) => DeliveryMapper.toOccurrenceDto(occurrence));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in GuestOrderController.deliverySlots');
      throw error;
    }
  }

  @Post(OrderConstants.GuestFindRoute)
  @HttpCode(HttpStatus.OK)
  @RateLimit(ThrottleBuckets.OrderLookup)
  @ApiOperation({ summary: 'One order placed without an account, by its number and phone number' })
  @ApiResponse({ status: HttpStatus.OK, type: GuestOrderDto })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'The two do not belong together' })
  @ApiResponse({ status: HttpStatus.TOO_MANY_REQUESTS, description: 'Rate limit exceeded' })
  async find(@Body() dto: FindGuestOrderDto): Promise<GuestOrderDto> {
    try {
      return unwrapOrThrow(await this.guestOrders.find(dto));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in GuestOrderController.find');
      throw error;
    }
  }
}
