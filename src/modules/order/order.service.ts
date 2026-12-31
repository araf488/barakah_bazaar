import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { Money } from '../../common/money/money';
import { BangladeshPhone } from '../../common/phone/bangladesh-phone';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import {
  Address,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import { CartWithItems } from '../cart/cart.repository';
import {
  AdminOrderQueryDto,
  CancelOrderDto,
  OrderDto,
  OrderQueryDto,
  PlaceOrderDto,
  TransitionOrderDto,
} from './dto/order.dto';
import {
  CUSTOMER_CANCELLABLE,
  ORDER_TRANSITIONS,
  OrderConstants,
  OrderMessages,
} from './order.constants';
import { SlotOccurrence } from '../delivery/slot-availability';
import { CheckoutSources } from './checkout-sources';
import { OrderAnnouncer } from './order-announcer';
import { OrderMapper, isPaymentHeld } from './order.mapper';
import { OrderPlacement, refuseShortfall } from './order-placement';
import {
  OrderRepository,
  OrderWithDetail,
  MOVES_A_HOLD_STOPS,
  PAYMENT_HELD,
  StockShortfall,
  TRANSITION_STALE,
} from './order.repository';

/**
 * Placing and moving orders.
 *
 * Checkout is the moment every earlier "we'll check this later" comes due: the basket is
 * re-priced, stock is re-checked, the address is re-proved to belong to the caller, and only
 * then is the whole thing written in one transaction that also holds the stock and empties
 * the basket.
 *
 * Status changes are a state machine rather than a settable column. An order that jumps from
 * PLACED to DELIVERED skipped the dispatch that decrements stock, and nothing downstream
 * would notice until a count came up short.
 */

@Injectable()
export class OrderService {
  constructor(
    private readonly repository: OrderRepository,
    private readonly sources: CheckoutSources,
    private readonly authService: AuthService,
    private readonly announcer: OrderAnnouncer,
    private readonly placement: OrderPlacement,
    @InjectPinoLogger(OrderService.name) private readonly logger: PinoLogger,
  ) {}

  async placeOrder(
    user: AuthenticatedUser,
    dto: PlaceOrderDto,
  ): Promise<ServiceResponse<OrderDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const cart = await this.sources.carts.findOrCreate(owner.data);
      if (cart === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      if (cart.items.length === 0) {
        return serviceFail(HttpStatus.CONFLICT, OrderMessages.CartEmpty);
      }

      const found = await this.resolveAddress(owner.data, dto.addressId);
      if (!found.ok) {
        return found;
      }

      const priced = OrderService.assertPricesAccepted(cart, dto.acceptPriceChanges === true);
      if (!priced.ok) {
        return priced;
      }

      const placement = await this.placement.prepare({
        userId: owner.data,
        cartId: cart.id,
        guest: null,
        lines: cart.items,
        address: found.data,
        promotionCode: dto.promotionCode ?? null,
        choices: dto,
      });
      if (!placement.ok) {
        return placement;
      }

      const order = await this.placement.commit(placement.data);

      return order.ok ? serviceOk(OrderMapper.toDto(order.data, true)) : order;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderService.placeOrder');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Moves an online order to cash on delivery while it can still be paid for (spec §4): loads it
   * through the caller's own orders, refuses with 409 unless it is a PLACED, unpaid, still-held
   * online order with no captured charge, then switches it and stretches the hold to the COD
   * window. A failed read answers 503, never a refusal.
   */
  async switchToCod(user: AuthenticatedUser, id: string): Promise<ServiceResponse<OrderDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const order = await this.repository.findForUser(owner.data, id);

      if (!order) {
        return OrderService.single(order, true);
      }

      const refusal = await this.switchRefusal(order);
      if (refusal) {
        return refusal;
      }

      const holdUntil = new Date(
        Date.now() + OrderConstants.CodHoldHours * OrderConstants.MillisecondsPerHour,
      );
      const switched = await this.repository.switchToCod(order.id, holdUntil);

      if (switched === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      if (switched === TRANSITION_STALE) {
        // The order stopped being a PLACED online order after the read: paid, cancelled or
        // already switched. From where the caller stands it simply cannot switch any more.
        return serviceFail(HttpStatus.CONFLICT, OrderMessages.CannotSwitchToCod);
      }

      return serviceOk(OrderMapper.toDto(switched, true));
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in OrderService.switchToCod',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Why an order cannot switch to cash on delivery, or null when it can. Cheap checks on the
   * loaded order first, then the two reads: whether the hold is still live, and whether a
   * provider already holds the customer's money for it.
   */
  private async switchRefusal(order: OrderWithDetail): Promise<ServiceResponse<never> | null> {
    const cannotSwitch = serviceFail(HttpStatus.CONFLICT, OrderMessages.CannotSwitchToCod);
    const unavailable = serviceFail(
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorMessages.ServiceUnavailable,
    );

    if (
      order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY ||
      order.status !== OrderStatus.PLACED ||
      order.paymentStatus === PaymentStatus.PAID
    ) {
      return cannotSwitch;
    }

    const held = await this.repository.holdActive(order.id);
    if (held === null) {
      return unavailable;
    }
    if (!held) {
      return cannotSwitch;
    }

    const charged = await this.repository.hasCapturedCharge(order.id);
    if (charged === null) {
      return unavailable;
    }

    return charged ? cannotSwitch : null;
  }

  async listMyOrders(
    user: AuthenticatedUser,
    query: OrderQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<OrderDto>>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const where: Prisma.OrderWhereInput = {
        userId: owner.data,
        ...(query.status ? { status: query.status } : {}),
      };

      return await this.page(where, query);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderService.listMyOrders');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * One order of the customer's own, with how much of their online money is on its way back. That
   * figure is left out, not zero, when only it could not be read: the order is still worth showing.
   */
  async getMyOrder(user: AuthenticatedUser, id: string): Promise<ServiceResponse<OrderDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const order = await this.repository.findForUser(owner.data, id);
      const found = OrderService.single(order, true);
      if (!found.ok) {
        return found;
      }

      const refund = await this.repository.findRefundOnItsWay(id);

      return refund === null
        ? found
        : serviceOk({ ...found.data, refundOnItsWayPoysha: Money.toJsonNumber(refund) });
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in OrderService.getMyOrder',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** A customer cancelling their own order. Allowed only before it leaves the hub. */
  async cancelMyOrder(
    user: AuthenticatedUser,
    id: string,
    dto: CancelOrderDto,
  ): Promise<ServiceResponse<OrderDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const order = await this.repository.findForUser(owner.data, id);

      if (!order) {
        return OrderService.single(order, true);
      }

      if (!CUSTOMER_CANCELLABLE.includes(order.status)) {
        return serviceFail(HttpStatus.CONFLICT, OrderMessages.TooLateToCancel);
      }

      return await this.move(order, OrderStatus.CANCELLED, null, dto.reason ?? null);
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in OrderService.cancelMyOrder',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async listAllOrders(
    query: AdminOrderQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<OrderDto>>> {
    try {
      const where: Prisma.OrderWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
        ...(query.search ? { OR: OrderService.searchFilter(query.search) } : {}),
        ...(query.paymentHeld ? { AND: PAYMENT_HELD } : {}),
      };

      return await this.page(where, query);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderService.listAllOrders');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** One order for staff: any customer's, with its whole history including staff notes. */
  async getOrderForStaff(id: string): Promise<ServiceResponse<OrderDto>> {
    try {
      return OrderService.single(await this.repository.findById(id), true);
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in OrderService.getOrderForStaff',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * What a staff search matches: the order number and the recipient's name, case ignored, and
   * the phone when the text is one (see `BangladeshPhone.searchDigits`).
   */
  private static searchFilter(search: string): Prisma.OrderWhereInput[] {
    const filters: Prisma.OrderWhereInput[] = [
      { orderNumber: { contains: search, mode: 'insensitive' } },
      { recipientName: { contains: search, mode: 'insensitive' } },
    ];
    const digits = BangladeshPhone.searchDigits(search);
    if (digits !== null) {
      filters.push({ phone: { contains: digits } });
    }
    return filters;
  }

  /** Staff moving an order along, with the transition checked against the state machine. */
  async transitionOrder(
    user: AuthenticatedUser,
    id: string,
    dto: TransitionOrderDto,
  ): Promise<ServiceResponse<OrderDto>> {
    try {
      const actor = await this.authService.resolveActiveUserId(user);
      if (!actor.ok) {
        return actor;
      }

      const order = await this.repository.findById(id);

      if (!order) {
        return OrderService.single(order, false);
      }

      const refusal = OrderService.staffMoveRefusal(order, dto);
      if (refusal) {
        return refusal;
      }

      return await this.move(order, dto.status, actor.data, OrderService.staffNote(order, dto));
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in OrderService.transitionOrder',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /**
   * A move staff may not make although the state machine allows it: confirming an online
   * order that is not paid (M-13), which its payment does itself, in the capture; confirming a
   * guest's cash order nobody has called about; and picking or sending out an order whose payment
   * is held. Every other move is unaffected, cancelling a held order included.
   */
  private static staffMoveRefusal(
    order: OrderWithDetail,
    { status: to, calledCustomer }: TransitionOrderDto,
  ): ServiceResponse<never> | null {
    const confirmsUnpaid =
      order.status === OrderStatus.PLACED &&
      to === OrderStatus.CONFIRMED &&
      order.paymentStatus !== PaymentStatus.PAID;

    if (confirmsUnpaid && order.paymentMethod !== PaymentMethod.CASH_ON_DELIVERY) {
      return serviceFail(HttpStatus.CONFLICT, OrderMessages.UnpaidOnlineOrderCannotBeConfirmed);
    }

    if (confirmsUnpaid && order.userId === null && calledCustomer !== true) {
      return serviceFail(HttpStatus.CONFLICT, OrderMessages.GuestNeedsCall);
    }

    return MOVES_A_HOLD_STOPS.includes(to) && isPaymentHeld(order)
      ? serviceFail(HttpStatus.CONFLICT, OrderMessages.PaymentNeedsApproval)
      : null;
  }

  /** The staff note of a move, saying first that a guest was called when that is what let it happen. */
  private static staffNote(
    order: OrderWithDetail,
    { status, note, calledCustomer }: TransitionOrderDto,
  ): string | null {
    const wasCalled =
      order.userId === null && status === OrderStatus.CONFIRMED && calledCustomer === true;
    const said = [wasCalled ? OrderConstants.GuestCalledNote : null, note].filter(Boolean);

    return said.length > 0 ? said.join(' ') : null;
  }

  private async move(
    order: OrderWithDetail,
    to: OrderStatus,
    actorId: string | null,
    note: string | null,
  ): Promise<ServiceResponse<OrderDto>> {
    if (!ORDER_TRANSITIONS[order.status].includes(to)) {
      return serviceFail(
        HttpStatus.CONFLICT,
        formatMessage(OrderMessages.IllegalTransitionTemplate, order.status, to),
      );
    }

    const moved = await this.repository.transition(order.id, order.status, to, actorId, note);

    if (moved === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    if (moved === TRANSITION_STALE) {
      // Someone else moved the order after we read it. The move was legal from what we saw, so
      // say the order changed rather than claiming the move is illegal.
      return serviceFail(HttpStatus.CONFLICT, OrderMessages.OrderChangedConcurrently);
    }

    if (moved instanceof StockShortfall) {
      return refuseShortfall(OrderMessages.NotEnoughInDateTemplate, moved);
    }

    await this.announcer.announce(moved);

    return serviceOk(OrderMapper.toDto(moved, true));
  }

  private async page(
    where: Prisma.OrderWhereInput,
    query: OrderQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<OrderDto>>> {
    const page = await this.repository.findPage(where, query.skip, query.limit);

    if (page === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    return serviceOk(
      PaginatedResponseDto.of(
        page.items.map((order) => OrderMapper.toDto(order, false)),
        page.total,
        query.page,
        query.limit,
      ),
    );
  }

  /**
   * Refuses a basket whose prices moved unless the customer said they had seen the change.
   *
   * This is what the stored added-price is for. Charging the new price silently is the
   * complaint; refusing outright is the frustration. Confirming is neither.
   */
  private static assertPricesAccepted(
    cart: CartWithItems,
    accepted: boolean,
  ): ServiceResponse<void> {
    if (accepted) {
      return serviceOk<void>(undefined);
    }

    const changed = cart.items.some(
      (item) => item.variant.pricePoysha !== item.unitPricePoyshaAtAdd,
    );

    if (changed) {
      return serviceFail(HttpStatus.CONFLICT, OrderMessages.PricesChanged);
    }

    return serviceOk<void>(undefined);
  }

  /**
   * Delivery windows this customer can choose for their current basket and address.
   *
   * Deliberately on the ORDER service rather than the delivery one: answering it needs the
   * basket, the address and the hub that would pack it — the same three things checkout uses,
   * resolved by the same code. A second copy in the delivery module would be a second set of
   * rules to drift out of step with the one that actually books.
   */
  async listDeliverySlots(
    user: AuthenticatedUser,
    addressId: string,
    days: number,
  ): Promise<ServiceResponse<SlotOccurrence[]>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const cart = await this.sources.carts.findOrCreate(owner.data);

      if (cart === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      // The same check and words as checkout, so an address deleted in another tab reads the same
      // whether the customer was picking a slot or paying.
      const found = await this.resolveAddress(owner.data, addressId);
      if (!found.ok) {
        return found;
      }

      return await this.placement.listSlots(cart.items, found.data, days);
    } catch (error) {
      this.logger.error(
        { err: error, addressId },
        'Exception occurred in OrderService.listDeliverySlots',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * The delivery address, re-proved to be the caller's and not trusted from the request: the id is
   * the only thing a client controls, and it names somebody's home.
   */
  private async resolveAddress(
    userId: string,
    addressId: string,
  ): Promise<ServiceResponse<Address>> {
    const address = await this.sources.addresses.findOneForUser(userId, addressId);

    if (address === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    return address === undefined
      ? serviceFail(HttpStatus.NOT_FOUND, OrderMessages.AddressUnavailable)
      : serviceOk(address);
  }

  private static single(
    order: OrderWithDetail | null | undefined,
    withEvents: boolean,
  ): ServiceResponse<OrderDto> {
    if (order === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    if (order === undefined) {
      return serviceFail(
        HttpStatus.NOT_FOUND,
        formatMessage(ErrorMessageTemplates.NotFound, OrderConstants.OrderResourceName),
      );
    }

    return serviceOk(OrderMapper.toDto(order, withEvents));
  }
}
