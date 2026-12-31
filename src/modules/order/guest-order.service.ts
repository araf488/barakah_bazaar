import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages, formatMessage } from '../../common/constants/error-messages.constants';
import { Money } from '../../common/money/money';
import { BangladeshPhone } from '../../common/phone/bangladesh-phone';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { PaymentMethod } from '../../infra/prisma/prisma-client';
import { CartRepository } from '../cart/cart.repository';
import { DeliveryConstants } from '../delivery/delivery.constants';
import { DeliveryService } from '../delivery/delivery.service';
import { DeliveryQuoteDto } from '../delivery/dto/delivery.dto';
import { SlotOccurrence } from '../delivery/slot-availability';
import { GeoService } from '../geo/geo.service';
import {
  FindGuestOrderDto,
  GuestDeliveryDto,
  GuestLineDto,
  GuestOrderDto,
  PlaceGuestOrderDto,
} from './dto/guest-order.dto';
import { OrderConstants, OrderMessages } from './order.constants';
import { OrderMapper } from './order.mapper';
import { CheckoutLine, DeliveryAddress, OrderPlacement } from './order-placement';
import { OrderRepository, PlaceOrderData } from './order.repository';

/**
 * Orders from people without an account.
 *
 * The order is priced, held and written exactly as an account's is (`OrderPlacement`). What differs
 * is trust: nobody has shown that the phone number or the email is theirs, so a cash order is small,
 * few run at once, and staff call before packing one. The order number and the phone number together
 * are what open the order again.
 */
@Injectable()
export class GuestOrderService {
  constructor(
    private readonly repository: OrderRepository,
    private readonly placement: OrderPlacement,
    private readonly carts: CartRepository,
    private readonly delivery: DeliveryService,
    private readonly geo: GeoService,
    @InjectPinoLogger(GuestOrderService.name) private readonly logger: PinoLogger,
  ) {}

  /** The delivery fee for a guest's basket and place. */
  async quote(dto: GuestDeliveryDto): Promise<ServiceResponse<DeliveryQuoteDto>> {
    try {
      const lines = await this.linesOf(dto.lines);

      return lines.ok
        ? await this.delivery.quote(
            { division: dto.division, district: dto.district, unit: dto.unit },
            OrderPlacement.subtotalOf(lines.data),
          )
        : lines;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in GuestOrderService.quote');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** The windows a guest's basket can be delivered in, or why no hub can serve it there. */
  async listDeliverySlots(dto: GuestDeliveryDto): Promise<ServiceResponse<SlotOccurrence[]>> {
    try {
      const lines = await this.linesOf(dto.lines);

      return lines.ok
        ? await this.placement.listSlots(
            lines.data,
            {
              division: dto.division,
              district: dto.district,
              upazila: dto.unit,
              latitude: null,
              longitude: null,
            },
            DeliveryConstants.SlotHorizonDays,
          )
        : lines;
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in GuestOrderService.listDeliverySlots',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Places a guest's order, once however often the same request is sent. */
  async place(dto: PlaceGuestOrderDto): Promise<ServiceResponse<GuestOrderDto>> {
    try {
      const phone = BangladeshPhone.normalize(dto.phone);
      const placed = await this.repository.findForGuest({ guestKey: dto.requestKey }, phone);
      if (placed === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      return placed === undefined
        ? await this.placeNew(dto, phone)
        : serviceOk(OrderMapper.toGuestDto(placed));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in GuestOrderService.place');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * One guest order, for whoever knows both its number and its phone number. The answer is the same
   * whichever of the two is wrong, so neither can be found out on its own.
   */
  async find({ orderNumber, phone }: FindGuestOrderDto): Promise<ServiceResponse<GuestOrderDto>> {
    try {
      const order = await this.repository.findForGuest(
        { orderNumber },
        BangladeshPhone.normalize(phone),
      );
      if (order === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }
      if (order === undefined) {
        return serviceFail(HttpStatus.NOT_FOUND, OrderMessages.GuestOrderNotFound);
      }

      // Left out, not zero, when only it could not be read: the order is still worth showing.
      const refund = await this.repository.findRefundOnItsWay(order.id);
      return serviceOk({
        ...OrderMapper.toGuestDto(order),
        ...(refund === null ? {} : { refundOnItsWayPoysha: Money.toJsonNumber(refund) }),
      });
    } catch (error) {
      this.logger.error(
        { err: error, orderNumber },
        'Exception occurred in GuestOrderService.find',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  private async placeNew(
    dto: PlaceGuestOrderDto,
    phone: string,
  ): Promise<ServiceResponse<GuestOrderDto>> {
    const place = this.validatePlace(dto);
    if (!place.ok) {
      return place;
    }

    const lines = await this.linesOf(dto.lines);
    if (!lines.ok) {
      return lines;
    }

    const placement = await this.placement.prepare({
      userId: null,
      cartId: null,
      guest: { email: dto.email ?? null, language: dto.language, key: dto.requestKey },
      lines: lines.data,
      address: GuestOrderService.addressOf(dto, phone),
      promotionCode: null,
      choices: dto,
    });
    if (!placement.ok) {
      return placement;
    }

    const refusal = GuestOrderService.refusalOf(placement.data, dto.seenTotalPoysha);
    if (refusal) {
      return refusal;
    }

    const order = await this.placement.commit(placement.data);
    if (order.ok) {
      return serviceOk(OrderMapper.toGuestDto(order.data));
    }

    // The same request may have arrived twice at once, and the other one has written the order.
    const twin = await this.repository.findForGuest({ guestKey: dto.requestKey }, phone);
    return twin ? serviceOk(OrderMapper.toGuestDto(twin)) : order;
  }

  /** The same check an address book entry gets. */
  private validatePlace(dto: PlaceGuestOrderDto): ServiceResponse<void> {
    return dto.unlistedLocation
      ? this.geo.validateDistrict(dto.division, dto.district)
      : this.geo.validateChain(dto.division, dto.district, dto.unit, dto.area ?? null);
  }

  /**
   * What a guest may not order although it could be packed: something that no longer costs what the
   * page said, or more cash at the door than we risk on somebody we do not know.
   */
  private static refusalOf(
    { totalPoysha, paymentMethod }: PlaceOrderData,
    seenTotalPoysha: number,
  ): ServiceResponse<never> | null {
    if (totalPoysha !== BigInt(seenTotalPoysha)) {
      return serviceFail(HttpStatus.CONFLICT, OrderMessages.PricesChanged);
    }

    const tooLarge =
      paymentMethod === PaymentMethod.CASH_ON_DELIVERY &&
      totalPoysha > OrderConstants.GuestMaxCashOrderPoysha;

    return tooLarge
      ? serviceFail(
          HttpStatus.CONFLICT,
          formatMessage(
            OrderMessages.CashOrderTooLargeTemplate,
            Money.toDecimalString(OrderConstants.GuestMaxCashOrderPoysha),
          ),
        )
      : null;
  }

  /** A guest's basket at live prices, in the order it was sent. All of it, or a refusal. */
  private async linesOf(
    wanted: readonly GuestLineDto[],
  ): Promise<ServiceResponse<readonly CheckoutLine[]>> {
    const variants = await this.carts.findOnSale(wanted.map(({ variantId }) => variantId));
    if (variants === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    const lines = wanted.flatMap(({ variantId, quantity }) => {
      const variant = byId.get(variantId);
      return variant ? [{ variantId, quantity, variant }] : [];
    });

    return lines.length === wanted.length
      ? serviceOk(lines)
      : serviceFail(HttpStatus.CONFLICT, OrderMessages.ItemGone);
  }

  private static addressOf(dto: PlaceGuestOrderDto, phone: string): DeliveryAddress {
    return {
      recipientName: dto.recipientName,
      phone,
      division: dto.division,
      district: dto.district,
      upazila: dto.unit,
      area: dto.area ?? null,
      addressLine: dto.addressLine,
      postCode: dto.postCode ?? null,
      latitude: dto.latitude ?? null,
      longitude: dto.longitude ?? null,
    };
  }
}
