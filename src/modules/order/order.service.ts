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
import { calendarDay } from '../../common/time/dhaka-clock';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import {
  Address,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  Warehouse,
} from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import { SellableStock, stockKey } from '../inventory/sellable-stock';
import { CartLine, CartWithItems } from '../cart/cart.repository';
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
import { reachWithin } from '../delivery/delivery-reach';
import { SlotOccurrence } from '../delivery/slot-availability';
import { DeliveryService } from '../delivery/delivery.service';
import { AppliedDiscount, DiscountBasis, PromotionService } from '../promotion/promotion.service';
import { NotificationService } from '../notification/notification.service';
import { CheckoutSources } from './checkout-sources';
import {
  OrderRepository,
  OrderWithDetail,
  PAYMENT_HELD,
  PlaceOrderData,
  StockShortfall,
  TRANSITION_STALE,
} from './order.repository';

/** Only the address fields the delivery-reach rules read. */
interface DeliveryDestinationAddress {
  readonly district: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
}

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
    private readonly notifications: NotificationService,
    private readonly delivery: DeliveryService,
    private readonly promotions: PromotionService,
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
      const address = found.data;

      const priced = OrderService.assertPricesAccepted(cart, dto.acceptPriceChanges === true);
      if (!priced.ok) {
        return priced;
      }

      const warehouse = await this.resolveWarehouse(cart, address);
      if (!warehouse.ok) {
        return warehouse;
      }

      // Resolved server-side, never taken from the request: a delivery charge the customer
      // can choose is a delivery charge the customer will choose to be zero.
      const delivery = await this.delivery.resolveFee(
        { division: address.division, district: address.district, unit: address.upazila },
        OrderService.subtotalOf(cart),
      );

      if (!delivery.ok) {
        return delivery;
      }

      // Priced after delivery, because FREE_DELIVERY discounts the fee that was just
      // resolved. Server-side for the same reason the fee is: a discount the client can
      // name is a discount the client will name as the whole basket.
      const discount = await this.resolveDiscount(dto, {
        subtotalPoysha: OrderService.subtotalOf(cart),
        deliveryFeePoysha: delivery.data.feePoysha,
        userId: owner.data,
      });

      if (!discount.ok) {
        return discount;
      }

      // Re-checked against the hub that will actually pack it. Availability was computed
      // when the customer opened the page; the cutoff can pass and the last place can go
      // between then and pressing pay.
      const slot = await this.resolveSlot(dto, warehouse.data, cart);

      if (!slot.ok) {
        return slot;
      }

      const placement = OrderService.toPlaceData(owner.data, cart, address, warehouse.data, dto, {
        deliveryFee: delivery.data.feePoysha,
        discount: discount.data,
        slot: slot.data,
      });

      // Last, because what an online method takes depends on the final total.
      const unpayable = this.sources.payments.refusalFor(
        placement.paymentMethod,
        placement.totalPoysha,
      );
      if (unpayable) {
        return unpayable;
      }

      const order = await this.repository.place(placement);

      if (order === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      if (order instanceof StockShortfall) {
        return OrderService.refuseShortfall(OrderMessages.InsufficientStockTemplate, order);
      }

      // Outside the transaction, and deliberately not awaited for its result: the order is
      // already committed, and a gateway that is slow or down must not hold the customer at
      // the checkout screen or undo a sale.
      await this.announce(order);

      return serviceOk(OrderService.toDto(order, true));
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

      return serviceOk(OrderService.toDto(switched, true));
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

      const refusal = OrderService.staffMoveRefusal(order, dto.status);
      if (refusal) {
        return refusal;
      }

      return await this.move(order, dto.status, actor.data, dto.note ?? null);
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
   * order that is not paid (M-13), which its payment does itself, in the capture; and picking an
   * order whose payment is held. Every other move is unaffected, cancelling a held order included.
   */
  private static staffMoveRefusal(
    order: OrderWithDetail,
    to: OrderStatus,
  ): ServiceResponse<never> | null {
    const confirmsUnpaidOnline =
      order.status === OrderStatus.PLACED &&
      to === OrderStatus.CONFIRMED &&
      order.paymentMethod !== PaymentMethod.CASH_ON_DELIVERY &&
      order.paymentStatus !== PaymentStatus.PAID;

    if (confirmsUnpaidOnline) {
      return serviceFail(HttpStatus.CONFLICT, OrderMessages.UnpaidOnlineOrderCannotBeConfirmed);
    }

    return to === OrderStatus.PICKING && OrderService.isPaymentHeld(order)
      ? serviceFail(HttpStatus.CONFLICT, OrderMessages.PaymentNeedsApproval)
      : null;
  }

  /** The same orders as {@link PAYMENT_HELD}, on one already read. */
  private static isPaymentHeld(order: OrderWithDetail): boolean {
    return order.status === OrderStatus.CONFIRMED && order.paymentHeldAt !== null;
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
      return OrderService.refuseShortfall(OrderMessages.NotEnoughInDateTemplate, moved);
    }

    await this.announce(moved);

    return serviceOk(OrderService.toDto(moved, true));
  }

  private static refuseShortfall(
    template: string,
    { units, itemName }: StockShortfall,
  ): ServiceResponse<never> {
    return serviceFail(HttpStatus.CONFLICT, formatMessage(template, String(units), itemName));
  }

  /**
   * Tells the customer where their order got to.
   *
   * Never throws and never reports failure upward: the status change has already committed,
   * and an order that moved but could not be announced is a message to retry, not a
   * transition to undo. NotificationService records the attempt and its sweep retries it.
   */
  private async announce(order: OrderWithDetail): Promise<void> {
    try {
      await this.notifyStatus(order);
    } catch (error) {
      // The catch that makes the guarantee real. NotificationService already swallows its own
      // failures, but this method is called from inside placeOrder's try block: without this,
      // anything thrown here would be caught there and turned into a 500 for an order that
      // has already committed and taken the customer's stock.
      this.logger.error(
        { err: error, orderId: order.id, status: order.status },
        'Order committed but could not be announced',
      );
    }
  }

  private async notifyStatus(order: OrderWithDetail): Promise<void> {
    await this.notifications.notifyOrderStatus(order.status, {
      userId: order.userId,
      // The phone snapshotted onto the order, not the account's: the customer chose who
      // receives this delivery, and that is who should hear about it.
      phone: order.phone,
      orderId: order.id,
      orderNumber: order.orderNumber,
      recipientName: order.recipientName,
      totalPoysha: order.totalPoysha,
    });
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
        page.items.map((order) => OrderService.toDto(order, false)),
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
   * Picks the hub that can fulfil the WHOLE basket.
   *
   * Splitting an order across hubs means two deliveries and two pick lists, which the
   * delivery module does not model yet — so a basket no single hub can satisfy is refused
   * rather than half-shipped.
   */
  private async resolveWarehouse(
    cart: CartWithItems,
    destination: DeliveryDestinationAddress,
  ): Promise<ServiceResponse<string>> {
    const [warehouses, stock] = await Promise.all([
      this.sources.inventory.listWarehouses(false),
      this.sources.inventory.findSellable(cart.items.map((item) => item.variantId)),
    ]);

    if (warehouses === null || stock === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    // Told apart from an address nobody reaches: another address will not bring the item back.
    const soldOut = OrderService.findSoldOut(cart, stock);

    if (soldOut) {
      return OrderService.refuseShortfall(OrderMessages.InsufficientStockTemplate, soldOut);
    }

    const unitsAt = new Map(
      stock.map((line) => [stockKey(line.warehouseId, line.variantId), line.units]),
    );

    // Remembered so the refusal can name the item that blocked every hub, rather than saying
    // only "we cannot deliver there" and leaving the customer to guess which line is at fault.
    let blockedBy: string | null = null;

    for (const warehouse of warehouses) {
      const coversBasket = cart.items.every(
        (item) => (unitsAt.get(stockKey(warehouse.id, item.variantId)) ?? 0) >= item.quantity,
      );

      if (!coversBasket || !OrderService.servesAddress(warehouse, destination)) {
        continue;
      }

      const blocked = OrderService.firstColdChainBlock(warehouse, cart, destination);

      if (blocked === null) {
        return serviceOk(warehouse.id);
      }

      blockedBy ??= blocked;
    }

    return blockedBy
      ? serviceFail(
          HttpStatus.CONFLICT,
          formatMessage(OrderMessages.PerishableOutOfRangeTemplate, blockedBy),
        )
      : serviceFail(HttpStatus.CONFLICT, OrderMessages.NoWarehouse);
  }

  /**
   * Whether the hub's own commercial radius covers this address.
   *
   * Unmeasurable distance passes. `serviceRadiusKm` is a business boundary rather than a
   * safety one, and coordinates are optional on addresses — refusing what cannot be measured
   * would start rejecting orders that succeed today, which is a regression dressed as a rule.
   */
  private static servesAddress(
    warehouse: Warehouse,
    destination: DeliveryDestinationAddress,
  ): boolean {
    return reachWithin(warehouse, destination, warehouse.serviceRadiusKm) !== 'too-far';
  }

  /**
   * The first perishable this hub cannot get to in time, or null when it can serve them all.
   *
   * Unlike the hub radius above, an unmeasurable distance here does NOT pass. A perishable's
   * `maxDeliveryDistanceKm` is a cold-chain limit, and since most addresses carry no
   * coordinates, treating "unknown" as "fine" would leave the limit decorative — which is
   * exactly the state this replaces. The district match is the coarsest honest proxy for
   * "close enough to arrive cold", and it is the only one that needs no coordinates.
   */
  private static firstColdChainBlock(
    warehouse: Warehouse,
    cart: CartWithItems,
    destination: DeliveryDestinationAddress,
  ): string | null {
    const blocked = cart.items.find((item) =>
      OrderService.isOutOfColdChainRange(warehouse, item, destination),
    );

    return blocked ? blocked.variant.product.nameEn : null;
  }

  /** Whether one line's cold-chain limit rules this hub out. */
  private static isOutOfColdChainRange(
    warehouse: Warehouse,
    item: CartLine,
    destination: DeliveryDestinationAddress,
  ): boolean {
    const { isPerishable, maxDeliveryDistanceKm, storageType } = item.variant.product;

    // A hub that cannot hold the condition cannot ship it, whatever the distance. Receipt
    // refuses to put it there in the first place; this is the second line of defence, for
    // stock that predates the rule or a hub whose capability was narrowed afterwards.
    if (!warehouse.storageTypes.includes(storageType)) {
      return true;
    }

    if (!isPerishable || maxDeliveryDistanceKm === null) {
      return false;
    }

    const reach = reachWithin(warehouse, destination, maxDeliveryDistanceKm);

    if (reach === 'unknown') {
      // No coordinates on either side. Same district is the coarsest honest proxy for "close
      // enough to arrive cold", and it is the only one that works without them.
      return destination.district !== warehouse.district;
    }

    return reach === 'too-far';
  }

  /** The first line all the hubs together have too little of, with what they do have. */
  private static findSoldOut(
    cart: CartWithItems,
    stock: readonly SellableStock[],
  ): StockShortfall | undefined {
    const unitsOf = (variantId: string): number =>
      stock
        .filter((line) => line.variantId === variantId)
        .reduce((total, line) => total + line.units, 0);
    const short = cart.items.find((item) => unitsOf(item.variantId) < item.quantity);

    return short && new StockShortfall(short.variant.product.nameEn, unitsOf(short.variantId));
  }

  /**
   * The promo code, if one was given.
   *
   * A bad code fails the checkout rather than being ignored: silently dropping it charges the
   * customer full price for an order they believed was discounted, which they discover on the
   * receipt.
   */
  private async resolveDiscount(
    dto: PlaceOrderDto,
    basis: DiscountBasis,
  ): Promise<ServiceResponse<AppliedDiscount | null>> {
    if (!dto.promotionCode) {
      return serviceOk<AppliedDiscount | null>(null);
    }

    const applied = await this.promotions.apply(dto.promotionCode, basis);

    return applied.ok ? serviceOk<AppliedDiscount | null>(applied.data) : applied;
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
      const address = found.data;

      const warehouse = await this.resolveWarehouse(cart, address);

      if (!warehouse.ok) {
        // No hub can serve this basket to this address, so no window can either. The
        // refusal already explains why — an empty list would not.
        return warehouse;
      }

      return await this.delivery.listSlots(
        warehouse.data,
        OrderService.basketNeedsCold(cart),
        days,
      );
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

  /**
   * The chosen delivery window, re-validated, or null when none was chosen.
   *
   * A slot is optional: an order with no window is delivered whenever the hub gets to it,
   * which is how dry goods have always worked. Sending a date without a slot, or a slot
   * without a date, is a client bug rather than a choice, and is refused.
   */
  private async resolveSlot(
    dto: PlaceOrderDto,
    warehouseId: string,
    cart: CartWithItems,
  ): Promise<ServiceResponse<{ slotId: string; date: Date } | null>> {
    if (!dto.deliverySlotId && !dto.deliveryDate) {
      return serviceOk<{ slotId: string; date: Date } | null>(null);
    }

    if (!dto.deliverySlotId || !dto.deliveryDate) {
      return serviceFail(HttpStatus.BAD_REQUEST, OrderMessages.SlotNeedsDate);
    }

    const date = calendarDay(dto.deliveryDate);

    const bookable = await this.delivery.assertSlotBookable(
      dto.deliverySlotId,
      date,
      warehouseId,
      OrderService.basketNeedsCold(cart),
    );

    return bookable.ok
      ? serviceOk<{ slotId: string; date: Date } | null>({ slotId: dto.deliverySlotId, date })
      : bookable;
  }

  /** Whether anything in the basket has to stay cold on the van. */
  private static basketNeedsCold(cart: CartWithItems): boolean {
    return cart.items.some((item) => item.variant.product.isPerishable);
  }

  /** What the customer actually owes, never below zero. */
  private static chargeable(subtotal: bigint, deliveryFee: bigint, discount: bigint): bigint {
    const total = subtotal + deliveryFee - discount;
    return total > 0n ? total : 0n;
  }

  /** The basket's value at live prices. One definition, used for the fee and for the order. */
  private static subtotalOf(cart: CartWithItems): bigint {
    return cart.items.reduce(
      (total, item) => total + item.variant.pricePoysha * BigInt(item.quantity),
      0n,
    );
  }

  private static toPlaceData(
    userId: string,
    cart: CartWithItems,
    address: {
      recipientName: string;
      phone: string;
      division: string;
      district: string;
      upazila: string;
      area: string | null;
      addressLine: string;
      postCode: string | null;
      latitude: number | null;
      longitude: number | null;
    },
    warehouseId: string,
    dto: PlaceOrderDto,
    money: {
      deliveryFee: bigint;
      discount: AppliedDiscount | null;
      slot: { slotId: string; date: Date } | null;
    },
  ): PlaceOrderData {
    const items = cart.items.map((item) => ({
      variantId: item.variantId,
      sku: item.variant.sku,
      productNameEn: item.variant.product.nameEn,
      productNameBn: item.variant.product.nameBn,
      variantNameEn: item.variant.nameEn,
      quantity: item.quantity,
      unitPricePoysha: item.variant.pricePoysha,
      lineTotalPoysha: item.variant.pricePoysha * BigInt(item.quantity),
    }));

    const subtotal = items.reduce((total, item) => total + item.lineTotalPoysha, 0n);

    return {
      userId,
      warehouseId,
      paymentMethod: dto.paymentMethod ?? PaymentMethod.CASH_ON_DELIVERY,
      address: {
        recipientName: address.recipientName,
        phone: address.phone,
        division: address.division,
        district: address.district,
        upazila: address.upazila,
        area: address.area,
        addressLine: address.addressLine,
        postCode: address.postCode,
        latitude: address.latitude,
        longitude: address.longitude,
      },
      customerNote: dto.customerNote ?? null,
      subtotalPoysha: subtotal,
      deliveryFeePoysha: money.deliveryFee,
      discountPoysha: money.discount?.discountPoysha ?? 0n,
      // Floored at zero. A discount larger than the bill would be money owed to the customer,
      // which no promo code is allowed to create.
      totalPoysha: OrderService.chargeable(
        subtotal,
        money.deliveryFee,
        money.discount?.discountPoysha ?? 0n,
      ),
      promotion: money.discount
        ? { id: money.discount.promotion.id, discountPoysha: money.discount.discountPoysha }
        : null,
      delivery: money.slot,
      items,
      cartId: cart.id,
    };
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

    return serviceOk(OrderService.toDto(order, withEvents));
  }

  private static toDto(order: OrderWithDetail, withEvents: boolean): OrderDto {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      paymentHeld: OrderService.isPaymentHeld(order),
      recipientName: order.recipientName,
      phone: order.phone,
      division: order.division,
      district: order.district,
      unit: order.upazila,
      area: order.area,
      addressLine: order.addressLine,
      postCode: order.postCode,
      subtotalPoysha: Money.toJsonNumber(order.subtotalPoysha),
      deliveryFeePoysha: Money.toJsonNumber(order.deliveryFeePoysha),
      discountPoysha: Money.toJsonNumber(order.discountPoysha),
      totalPoysha: Money.toJsonNumber(order.totalPoysha),
      totalFormatted: Money.format(order.totalPoysha),
      customerNote: order.customerNote,
      placedAt: order.placedAt,
      deliveredAt: order.deliveredAt,
      items: order.items.map((item) => ({
        id: item.id,
        sku: item.sku,
        productNameEn: item.productNameEn,
        productNameBn: item.productNameBn,
        variantNameEn: item.variantNameEn,
        quantity: item.quantity,
        unitPricePoysha: Money.toJsonNumber(item.unitPricePoysha),
        lineTotalPoysha: Money.toJsonNumber(item.lineTotalPoysha),
        lineTotalFormatted: Money.format(item.lineTotalPoysha),
      })),
      ...(withEvents
        ? {
            events: order.events.map((event) => ({
              fromStatus: event.fromStatus,
              toStatus: event.toStatus,
              note: event.note,
              createdAt: event.createdAt,
            })),
          }
        : {}),
      canCancel: CUSTOMER_CANCELLABLE.includes(order.status),
    };
  }
}
