import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages, formatMessage } from '../../common/constants/error-messages.constants';
import { calendarDay } from '../../common/time/dhaka-clock';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { PaymentMethod, Warehouse } from '../../infra/prisma/prisma-client';
import { CartLine } from '../cart/cart.repository';
import { reachWithin } from '../delivery/delivery-reach';
import { DeliveryService } from '../delivery/delivery.service';
import { SlotOccurrence } from '../delivery/slot-availability';
import { SellableStock, stockKey } from '../inventory/sellable-stock';
import { AppliedDiscount, DiscountBasis, PromotionService } from '../promotion/promotion.service';
import { CheckoutSources } from './checkout-sources';
import { OrderAnnouncer } from './order-announcer';
import { OrderConstants, OrderMessages } from './order.constants';
import {
  CASH_ORDER_LIMIT,
  OrderRepository,
  OrderWithDetail,
  PlaceOrderData,
  StockShortfall,
} from './order.repository';

/** One thing being bought, at its live price: a line of a saved basket, or of a guest's. */
export type CheckoutLine = Pick<CartLine, 'variantId' | 'quantity' | 'variant'>;

/** Where an order goes: a saved address, or one a guest typed. */
export type DeliveryAddress = PlaceOrderData['address'];

/** As much of it as decides which hub can reach it. */
export type DeliveryPlace = Pick<
  DeliveryAddress,
  'division' | 'district' | 'upazila' | 'latitude' | 'longitude'
>;

/** What the customer picked on the checkout page. */
export interface OrderChoices {
  readonly paymentMethod?: PaymentMethod;
  readonly deliverySlotId?: string | null;
  readonly deliveryDate?: string | null;
  readonly customerNote?: string | null;
}

/** Everything an order is made of, before any of it is checked or priced. */
export interface Purchase {
  /** The account that buys, or null for a guest. */
  readonly userId: string | null;
  /** The saved basket to empty once the order is written. A guest's is not ours to empty. */
  readonly cartId: string | null;
  readonly guest: PlaceOrderData['guest'];
  readonly lines: readonly CheckoutLine[];
  readonly address: DeliveryAddress;
  /** Null for a guest: a code is counted against an account. */
  readonly promotionCode: string | null;
  readonly choices: OrderChoices;
}

/** Says which item there is too little of, and how much is left. */
export const refuseShortfall = (
  template: string,
  { units, itemName }: StockShortfall,
): ServiceResponse<never> =>
  serviceFail(HttpStatus.CONFLICT, formatMessage(template, String(units), itemName));

/**
 * Turning a basket and an address into an order, the same for an account and for a guest: which hub
 * packs it, what delivery and a promo code come to, whether the window is still free, and only then
 * one write that also holds the stock.
 */
@Injectable()
export class OrderPlacement {
  constructor(
    private readonly repository: OrderRepository,
    private readonly sources: CheckoutSources,
    private readonly delivery: DeliveryService,
    private readonly promotions: PromotionService,
    private readonly announcer: OrderAnnouncer,
    @InjectPinoLogger(OrderPlacement.name) private readonly logger: PinoLogger,
  ) {}

  /** Checks and prices a purchase. Nothing is written yet. */
  async prepare(purchase: Purchase): Promise<ServiceResponse<PlaceOrderData>> {
    try {
      const { lines, address, choices } = purchase;
      const warehouse = await this.resolveWarehouse(lines, address);
      if (!warehouse.ok) {
        return warehouse;
      }

      // Resolved server-side, never taken from the request: a delivery charge the customer
      // can choose is a delivery charge the customer will choose to be zero.
      const subtotalPoysha = OrderPlacement.subtotalOf(lines);
      const delivery = await this.delivery.resolveFee(
        { division: address.division, district: address.district, unit: address.upazila },
        subtotalPoysha,
      );
      if (!delivery.ok) {
        return delivery;
      }

      // Priced after delivery, because FREE_DELIVERY discounts the fee that was just
      // resolved. Server-side for the same reason the fee is: a discount the client can
      // name is a discount the client will name as the whole basket.
      const discount = await this.resolveDiscount(purchase, {
        subtotalPoysha,
        deliveryFeePoysha: delivery.data.feePoysha,
      });
      if (!discount.ok) {
        return discount;
      }

      // Re-checked against the hub that will actually pack it. Availability was computed
      // when the customer opened the page; the cutoff can pass and the last place can go
      // between then and pressing pay.
      const slot = await this.resolveSlot(choices, warehouse.data, lines);
      if (!slot.ok) {
        return slot;
      }

      const placement = OrderPlacement.toPlaceData(purchase, warehouse.data, {
        deliveryFee: delivery.data.feePoysha,
        discount: discount.data,
        slot: slot.data,
      });

      // Last, because what an online method takes depends on the final total.
      return (
        this.sources.payments.refusalFor(placement.paymentMethod, placement.totalPoysha) ??
        serviceOk(placement)
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderPlacement.prepare');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Writes a prepared order and tells the customer. */
  async commit(placement: PlaceOrderData): Promise<ServiceResponse<OrderWithDetail>> {
    try {
      const order = await this.repository.place(placement);

      if (order === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      if (order === CASH_ORDER_LIMIT) {
        return serviceFail(
          HttpStatus.CONFLICT,
          formatMessage(
            OrderMessages.TooManyCashOrdersTemplate,
            String(OrderConstants.GuestMaxRunningCashOrders),
          ),
        );
      }

      if (order instanceof StockShortfall) {
        return refuseShortfall(OrderMessages.InsufficientStockTemplate, order);
      }

      // Outside the transaction, and it cannot fail the order: the order is already committed, and
      // a gateway that is slow or down must not undo a sale.
      await this.announcer.announce(order);

      return serviceOk(order);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderPlacement.commit');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * The windows a basket can be delivered in, from the hub that would pack it. A basket no hub can
   * serve is refused with the reason, which an empty list would not give.
   */
  async listSlots(
    lines: readonly CheckoutLine[],
    address: DeliveryPlace,
    days: number,
  ): Promise<ServiceResponse<SlotOccurrence[]>> {
    try {
      const warehouse = await this.resolveWarehouse(lines, address);

      return warehouse.ok
        ? await this.delivery.listSlots(warehouse.data, OrderPlacement.basketNeedsCold(lines), days)
        : warehouse;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderPlacement.listSlots');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /**
   * Picks the hub that can fulfil the WHOLE basket.
   *
   * Splitting an order across hubs means two deliveries and two pick lists, which the
   * delivery module does not model yet — so a basket no single hub can satisfy is refused
   * rather than half-shipped.
   */
  private async resolveWarehouse(
    lines: readonly CheckoutLine[],
    destination: DeliveryPlace,
  ): Promise<ServiceResponse<string>> {
    const [warehouses, stock] = await Promise.all([
      this.sources.inventory.listWarehouses(false),
      this.sources.inventory.findSellable(lines.map((item) => item.variantId)),
    ]);

    if (warehouses === null || stock === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    // Told apart from an address nobody reaches: another address will not bring the item back.
    const soldOut = OrderPlacement.findSoldOut(lines, stock);

    if (soldOut) {
      return refuseShortfall(OrderMessages.InsufficientStockTemplate, soldOut);
    }

    const unitsAt = new Map(
      stock.map((line) => [stockKey(line.warehouseId, line.variantId), line.units]),
    );

    // Remembered so the refusal can name the item that blocked every hub, rather than saying
    // only "we cannot deliver there" and leaving the customer to guess which line is at fault.
    let blockedBy: string | null = null;

    for (const warehouse of warehouses) {
      const coversBasket = lines.every(
        (item) => (unitsAt.get(stockKey(warehouse.id, item.variantId)) ?? 0) >= item.quantity,
      );

      if (!coversBasket || !OrderPlacement.servesAddress(warehouse, destination)) {
        continue;
      }

      const blocked = OrderPlacement.firstColdChainBlock(warehouse, lines, destination);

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
  private static servesAddress(warehouse: Warehouse, destination: DeliveryPlace): boolean {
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
    lines: readonly CheckoutLine[],
    destination: DeliveryPlace,
  ): string | null {
    const blocked = lines.find((item) =>
      OrderPlacement.isOutOfColdChainRange(warehouse, item, destination),
    );

    return blocked ? blocked.variant.product.nameEn : null;
  }

  /** Whether one line's cold-chain limit rules this hub out. */
  private static isOutOfColdChainRange(
    warehouse: Warehouse,
    item: CheckoutLine,
    destination: DeliveryPlace,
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
    lines: readonly CheckoutLine[],
    stock: readonly SellableStock[],
  ): StockShortfall | undefined {
    const unitsOf = (variantId: string): number =>
      stock
        .filter((line) => line.variantId === variantId)
        .reduce((total, line) => total + line.units, 0);
    const short = lines.find((item) => unitsOf(item.variantId) < item.quantity);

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
    { promotionCode, userId }: Purchase,
    price: Omit<DiscountBasis, 'userId'>,
  ): Promise<ServiceResponse<AppliedDiscount | null>> {
    if (!promotionCode || userId === null) {
      return serviceOk<AppliedDiscount | null>(null);
    }

    const applied = await this.promotions.apply(promotionCode, { ...price, userId });

    return applied.ok ? serviceOk<AppliedDiscount | null>(applied.data) : applied;
  }

  /**
   * The chosen delivery window, re-validated, or null when none was chosen.
   *
   * A slot is optional: an order with no window is delivered whenever the hub gets to it,
   * which is how dry goods have always worked. Sending a date without a slot, or a slot
   * without a date, is a client bug rather than a choice, and is refused.
   */
  private async resolveSlot(
    choices: OrderChoices,
    warehouseId: string,
    lines: readonly CheckoutLine[],
  ): Promise<ServiceResponse<{ slotId: string; date: Date } | null>> {
    if (!choices.deliverySlotId && !choices.deliveryDate) {
      return serviceOk<{ slotId: string; date: Date } | null>(null);
    }

    if (!choices.deliverySlotId || !choices.deliveryDate) {
      return serviceFail(HttpStatus.BAD_REQUEST, OrderMessages.SlotNeedsDate);
    }

    const date = calendarDay(choices.deliveryDate);

    const bookable = await this.delivery.assertSlotBookable(
      choices.deliverySlotId,
      date,
      warehouseId,
      OrderPlacement.basketNeedsCold(lines),
    );

    return bookable.ok
      ? serviceOk<{ slotId: string; date: Date } | null>({ slotId: choices.deliverySlotId, date })
      : bookable;
  }

  /** Whether anything in the basket has to stay cold on the van. */
  private static basketNeedsCold(lines: readonly CheckoutLine[]): boolean {
    return lines.some((item) => item.variant.product.isPerishable);
  }

  /** What the customer actually owes, never below zero. */
  private static chargeable(subtotal: bigint, deliveryFee: bigint, discount: bigint): bigint {
    const total = subtotal + deliveryFee - discount;
    return total > 0n ? total : 0n;
  }

  /** The basket's value at live prices. One definition, used for the fee and for the order. */
  static subtotalOf(lines: readonly CheckoutLine[]): bigint {
    return lines.reduce(
      (total, item) => total + item.variant.pricePoysha * BigInt(item.quantity),
      0n,
    );
  }

  private static toPlaceData(
    { userId, cartId, guest, lines, address, choices }: Purchase,
    warehouseId: string,
    money: {
      deliveryFee: bigint;
      discount: AppliedDiscount | null;
      slot: { slotId: string; date: Date } | null;
    },
  ): PlaceOrderData {
    const items = lines.map((item) => ({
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
      paymentMethod: choices.paymentMethod ?? PaymentMethod.CASH_ON_DELIVERY,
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
      customerNote: choices.customerNote ?? null,
      subtotalPoysha: subtotal,
      deliveryFeePoysha: money.deliveryFee,
      discountPoysha: money.discount?.discountPoysha ?? 0n,
      // Floored at zero. A discount larger than the bill would be money owed to the customer,
      // which no promo code is allowed to create.
      totalPoysha: OrderPlacement.chargeable(
        subtotal,
        money.deliveryFee,
        money.discount?.discountPoysha ?? 0n,
      ),
      promotion: money.discount
        ? { id: money.discount.promotion.id, discountPoysha: money.discount.discountPoysha }
        : null,
      delivery: money.slot,
      items,
      cartId,
      guest,
    };
  }
}
