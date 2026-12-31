import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  Language,
  Order,
  OrderStatus,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  PaymentTransactionStatus,
  Prisma,
  StockMovementReason,
} from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { consumeFefo } from '../inventory/batch-consumption';
import { lockStockLevels, sellableUnits, StockLevels } from '../inventory/sellable-stock';
import { comingBackQuery } from '../payment/owed.sql';
import { OrderConstants, RUNNING_STATUSES } from './order.constants';

export type OrderResult = Order | null | undefined;

/** The order shape every repository read returns. Exported so a settle in another module returns the same. */
export const orderInclude = {
  items: true,
  events: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.OrderInclude;

/**
 * Where a held payment stops an order: before it is picked, or before it leaves when a cash order was
 * paid online while it was being packed.
 */
export const HOLDABLE_STATUSES: OrderStatus[] = [OrderStatus.CONFIRMED, OrderStatus.PICKING];

/** An order waiting for staff to approve its payment. A cancelled one is past needing that. */
export const PAYMENT_HELD = {
  status: { in: HOLDABLE_STATUSES },
  paymentHeldAt: { not: null },
} satisfies Prisma.OrderWhereInput;

/** The moves a held payment stops: packing the order, and sending it out. */
export const MOVES_A_HOLD_STOPS: readonly OrderStatus[] = [
  OrderStatus.PICKING,
  OrderStatus.DISPATCHED,
];

export type OrderWithDetail = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/**
 * What an order email shows: the basket and the delivery window as it stands today. `payments` holds
 * only the refund the email is about, once its money went back, and is empty in every other email.
 */
const emailInclude = (refundId: string | null) =>
  ({
    items: true,
    deliverySlot: { select: { startMinute: true, endMinute: true } },
    redemptions: { select: { promotion: { select: { code: true } } } },
    // Only how it was cancelled: the rest of the history is no part of an email.
    events: {
      where: { toStatus: OrderStatus.CANCELLED },
      select: { toStatus: true, actorId: true, note: true },
    },
    payments: {
      where: {
        id: { in: refundId === null ? [] : [refundId] },
        direction: PaymentDirection.REFUND,
        status: PaymentTransactionStatus.CAPTURED,
      },
      select: { method: true, amountPoysha: true, capturedAt: true },
    },
  }) satisfies Prisma.OrderInclude;

export type OrderForEmail = Prisma.OrderGetPayload<{ include: ReturnType<typeof emailInclude> }>;

/** What `transition` returns when the order was no longer in the status the caller expected. */
export const TRANSITION_STALE = 'stale' as const;

/** What `place` returns when a guest's phone number has as many cash orders running as it may. */
export const CASH_ORDER_LIMIT = 'cash-order-limit' as const;

/** How a guest names their order: the number they were given, or the key their checkout page made. */
export type GuestOrderName = { orderNumber: string } | { guestKey: string };

/** An item the hub no longer has enough of. Nothing was written. */
export class StockShortfall {
  constructor(
    readonly itemName: string,
    /** What the hub does have. */
    readonly units: number,
  ) {}
}

/** Rolls the transition back. Caught in `transition`, never seen outside this file. */
class ShortfallError extends Error {
  constructor(readonly shortfall: StockShortfall) {
    super('Not enough stock in date');
  }
}

const NO_STOCK: StockLevels = { onHand: 0, reserved: 0, expired: 0 };

export interface OrderPage {
  items: OrderWithDetail[];
  total: number;
}

/** Everything needed to write one order, already validated and priced. */
export interface PlaceOrderData {
  /** The account that buys, or null for a guest, whose details are in `guest`. */
  userId: string | null;
  guest: { email: string | null; language: Language; key: string } | null;
  warehouseId: string;
  paymentMethod: Prisma.OrderCreateInput['paymentMethod'];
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
  };
  customerNote: string | null;
  subtotalPoysha: bigint;
  deliveryFeePoysha: bigint;
  discountPoysha: bigint;
  totalPoysha: bigint;
  /** The promotion redeemed, if any. Recorded in the same transaction as the order. */
  promotion: { id: string; discountPoysha: bigint } | null;
  /** The delivery window booked, if the customer chose one. */
  delivery: { slotId: string; date: Date } | null;
  items: {
    variantId: string;
    sku: string;
    productNameEn: string;
    productNameBn: string;
    variantNameEn: string;
    quantity: number;
    unitPricePoysha: bigint;
    lineTotalPoysha: bigint;
  }[];
  /** The saved basket to empty, if there is one. */
  cartId: string | null;
}

/**
 * Order persistence.
 *
 * Placing an order does five things that must all happen or none: allocate the order number,
 * write the order and its lines, hold the stock, record the opening event, and empty the
 * basket. A partial failure here is the worst outcome in the system — stock held for an order
 * that does not exist, or an order for stock nobody reserved.
 */
@Injectable()
export class OrderRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(OrderRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Writes the order, or answers a {@link StockShortfall} when an item sold out or expired after
   * checkout looked. The stock is locked first, so two customers cannot both get the last unit.
   */
  async place(
    data: PlaceOrderData,
  ): Promise<OrderWithDetail | StockShortfall | typeof CASH_ORDER_LIMIT | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (await OrderRepository.isOverCashLimit(tx, data)) {
          return CASH_ORDER_LIMIT;
        }

        const shortfall = await OrderRepository.findShortfall(
          tx,
          data.warehouseId,
          data.items,
          sellableUnits,
          new Date(),
        );

        if (shortfall) {
          return shortfall;
        }

        const orderNumber = await OrderRepository.nextOrderNumber(tx);

        const order = await tx.order.create({
          data: {
            orderNumber,
            ...OrderRepository.buyerOf(data),
            warehouse: { connect: { id: data.warehouseId } },
            paymentMethod: data.paymentMethod,
            ...data.address,
            customerNote: data.customerNote,
            subtotalPoysha: data.subtotalPoysha,
            deliveryFeePoysha: data.deliveryFeePoysha,
            discountPoysha: data.discountPoysha,
            totalPoysha: data.totalPoysha,
            // Written with the order, so a booked place and the order holding it cannot
            // exist apart. Capacity is counted from these rows.
            ...(data.delivery
              ? {
                  deliverySlot: { connect: { id: data.delivery.slotId } },
                  deliveryDate: data.delivery.date,
                }
              : {}),
            items: { create: data.items },
            events: { create: { toStatus: OrderStatus.PLACED } },
          },
          include: orderInclude,
        });

        // The hold, and the mirrored counter the stock screens read. Both, or neither.
        //
        // The window depends on what we are waiting for. A prepaid order is waiting on a
        // customer at a payment screen, so minutes. A COD order is waiting on staff to
        // confirm it, which can take a day — applying the payment window there would return
        // stock for a perfectly good order and then sell it twice.
        const expiresAt = OrderRepository.holdExpiry(data.paymentMethod);

        for (const item of data.items) {
          await tx.stockReservation.create({
            data: {
              warehouse: { connect: { id: data.warehouseId } },
              variant: { connect: { id: item.variantId } },
              quantity: item.quantity,
              referenceType: 'Order',
              referenceId: order.id,
              expiresAt,
            },
          });

          await tx.inventory.update({
            where: {
              warehouseId_variantId: {
                warehouseId: data.warehouseId,
                variantId: item.variantId,
              },
            },
            data: { quantityReserved: { increment: item.quantity } },
          });

          await tx.stockMovement.create({
            data: {
              warehouse: { connect: { id: data.warehouseId } },
              variant: { connect: { id: item.variantId } },
              delta: 0,
              reason: StockMovementReason.RESERVED,
              note: `Reserved for order ${orderNumber}`,
              referenceType: 'Order',
              referenceId: order.id,
            },
          });
        }

        if (data.promotion && data.userId !== null) {
          // In the order transaction on purpose. A redemption row is what enforces the usage
          // limit, so one written separately could be lost while the discount was still
          // granted — or counted against a customer whose order then failed to write.
          await tx.promotionRedemption.create({
            data: {
              promotionId: data.promotion.id,
              orderId: order.id,
              userId: data.userId,
              discountPoysha: data.promotion.discountPoysha,
            },
          });
        }

        if (data.cartId !== null) {
          await tx.cartItem.deleteMany({ where: { cartId: data.cartId } });
        }

        return order;
      });
    } catch (error) {
      this.logger.error(
        { err: error, userId: data.userId },
        'Exception occurred in OrderRepository.place',
      );
      return null;
    }
  }

  /** Who an order belongs to: an account, or a guest and what they left us. */
  private static buyerOf({ userId, guest }: PlaceOrderData): Partial<Prisma.OrderCreateInput> {
    return {
      ...(userId === null ? {} : { user: { connect: { id: userId } } }),
      ...(guest === null
        ? {}
        : { guestEmail: guest.email, guestLanguage: guest.language, guestKey: guest.key }),
    };
  }

  /**
   * Whether a guest's cash order is one too many for its phone number. Every running cash order to
   * that number counts, whoever placed it. The number is locked first, so two orders placed at once
   * cannot both be the last one allowed.
   */
  private static async isOverCashLimit(
    tx: Prisma.TransactionClient,
    { guest, paymentMethod, address }: PlaceOrderData,
  ): Promise<boolean> {
    if (guest === null || paymentMethod !== PaymentMethod.CASH_ON_DELIVERY) {
      return false;
    }

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${address.phone}, 0))`;
    const running = await tx.order.count({
      where: {
        phone: address.phone,
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        status: { in: [...RUNNING_STATUSES] },
      },
    });

    return running >= OrderConstants.GuestMaxRunningCashOrders;
  }

  /**
   * Locks the stock of every line and answers the first one the hub is short of. `countUnits` is
   * what may be drawn on: an order being placed cannot touch what others have reserved, while
   * one being dispatched is taking its own reservation.
   */
  private static async findShortfall(
    tx: Prisma.TransactionClient,
    warehouseId: string,
    items: readonly { variantId: string; quantity: number; productNameEn: string }[],
    countUnits: (levels: StockLevels) => number,
    now: Date,
  ): Promise<StockShortfall | undefined> {
    const variantIds = items.map((item) => item.variantId);
    const levels = await lockStockLevels(tx, warehouseId, variantIds, now);
    const unitsOf = (variantId: string): number => countUnits(levels.get(variantId) ?? NO_STOCK);
    const short = items.find((item) => unitsOf(item.variantId) < item.quantity);

    return short && new StockShortfall(short.productNameEn, unitsOf(short.variantId));
  }

  /** How long this order's stock stays held, by what the order is waiting for. */
  private static holdExpiry(paymentMethod: PlaceOrderData['paymentMethod']): Date {
    const minutes =
      paymentMethod === PaymentMethod.CASH_ON_DELIVERY
        ? OrderConstants.CodHoldHours * 60
        : OrderConstants.PrepaymentHoldMinutes;

    return new Date(Date.now() + minutes * 60_000);
  }

  /**
   * Sequential and gap-tolerant: `BB-20260830-000042`.
   *
   * A sequence rather than counting rows, because two simultaneous checkouts must never be
   * handed the same number — a unique index alone would turn that race into a failed order.
   */
  private static async nextOrderNumber(tx: Prisma.TransactionClient): Promise<string> {
    const [row] = await tx.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('order_number_seq')`;
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');

    return `${OrderConstants.OrderNumberPrefix}-${day}-${String(row.nextval).padStart(6, '0')}`;
  }

  async findById(id: string): Promise<OrderWithDetail | null | undefined> {
    try {
      return (
        (await this.prisma.order.findUnique({ where: { id }, include: orderInclude })) ?? undefined
      );
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in OrderRepository.findById',
      );
      return null;
    }
  }

  /** `undefined` means no such order; `null` means it could not be read. */
  async findForEmail(id: string): Promise<OrderForEmail | null | undefined> {
    try {
      return (
        (await this.prisma.order.findUnique({ where: { id }, include: emailInclude(null) })) ??
        undefined
      );
    } catch (error) {
      this.logger.error(
        { err: error, orderId: id },
        'Exception occurred in OrderRepository.findForEmail',
      );
      return null;
    }
  }

  /**
   * The order one refund belongs to, with that refund, by the id of its ledger row. `undefined` means
   * no such refund; `null` means it could not be read.
   */
  async findForRefundEmail(refundId: string): Promise<OrderForEmail | null | undefined> {
    try {
      return (
        (await this.prisma.order.findFirst({
          where: { payments: { some: { id: refundId } } },
          include: emailInclude(refundId),
        })) ?? undefined
      );
    } catch (error) {
      this.logger.error(
        { err: error, refundId },
        'Exception occurred in OrderRepository.findForRefundEmail',
      );
      return null;
    }
  }

  /** Scoped by owner in the predicate, so another customer's id yields nothing. */
  async findForUser(userId: string, id: string): Promise<OrderWithDetail | null | undefined> {
    try {
      return (
        (await this.prisma.order.findFirst({ where: { id, userId }, include: orderInclude })) ??
        undefined
      );
    } catch (error) {
      this.logger.error(
        { err: error, userId, orderId: id },
        'Exception occurred in OrderRepository.findForUser',
      );
      return null;
    }
  }

  /**
   * A guest's order, by its name and the phone number on it. One placed with an account is never
   * found here: its owner signs in to see it.
   */
  async findForGuest(
    name: GuestOrderName,
    phone: string,
  ): Promise<OrderWithDetail | null | undefined> {
    try {
      return (
        (await this.prisma.order.findFirst({
          where: { ...name, phone, userId: null },
          include: orderInclude,
        })) ?? undefined
      );
    } catch (error) {
      this.logger.error(
        { err: error, ...name },
        'Exception occurred in OrderRepository.findForGuest',
      );
      return null;
    }
  }

  async findPage(
    where: Prisma.OrderWhereInput,
    skip: number,
    take: number,
  ): Promise<OrderPage | null> {
    try {
      const [items, total] = await this.prisma.$transaction([
        this.prisma.order.findMany({
          where,
          include: orderInclude,
          orderBy: { placedAt: 'desc' },
          skip,
          take,
        }),
        this.prisma.order.count({ where }),
      ]);

      return { items, total };
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderRepository.findPage');
      return null;
    }
  }

  /**
   * Moves an order, records the event, and settles the stock the move implies.
   *
   * The move is a compare-and-swap on `from`: the update only matches while the order is still
   * in the status the caller read. If something else got there first (the reservation sweeper
   * cancelling while a payment confirms, or two staff clicking at once) nothing matches, the
   * transaction does no stock, event or release work, and the caller gets
   * {@link TRANSITION_STALE} instead of a half-applied move.
   *
   * DISPATCHED is where reserved stock actually leaves the shelf: the hold is released and
   * the on-hand count drops. CANCELLED and REFUNDED release the hold without a sale. Doing
   * this anywhere but inside the status transition is how stock and orders drift apart.
   *
   * A dispatch the hub has too few in-date units for is undone whole, and answers a
   * {@link StockShortfall}.
   */
  async transition(
    orderId: string,
    from: OrderStatus,
    to: OrderStatus,
    actorId: string | null,
    note: string | null,
  ): Promise<OrderWithDetail | StockShortfall | typeof TRANSITION_STALE | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const swapped = await tx.order.updateMany({
          where: {
            id: orderId,
            status: from,
            // A payment can be held between the caller's read and this write.
            ...(MOVES_A_HOLD_STOPS.includes(to) ? { paymentHeldAt: null } : {}),
          },
          data: {
            status: to,
            ...(to === OrderStatus.DELIVERED ? { deliveredAt: new Date() } : {}),
            ...(to === OrderStatus.CANCELLED ? { cancelledAt: new Date() } : {}),
          },
        });

        if (swapped.count === 0) {
          return TRANSITION_STALE;
        }

        await tx.orderEvent.create({
          data: { orderId, fromStatus: from, toStatus: to, actorId, note },
        });

        const order = await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: orderInclude,
        });

        await OrderRepository.settleStock(tx, order, from, to);

        return order;
      });
    } catch (error) {
      if (error instanceof ShortfallError) {
        return error.shortfall;
      }

      this.logger.error(
        { err: error, orderId, from, to },
        'Exception occurred in OrderRepository.transition',
      );
      return null;
    }
  }

  /** The stock work a move implies, if any. */
  private static async settleStock(
    tx: Prisma.TransactionClient,
    order: OrderWithDetail,
    from: OrderStatus,
    to: OrderStatus,
  ): Promise<void> {
    if (to === OrderStatus.DISPATCHED) {
      await OrderRepository.commitStock(tx, order);
    }

    if (to === OrderStatus.CANCELLED || to === OrderStatus.REFUNDED) {
      await OrderRepository.releaseStock(tx, order, from);
    }
  }

  /** Reserved stock becomes sold: the hold clears and on-hand falls. In-date batches only. */
  private static async commitStock(
    tx: Prisma.TransactionClient,
    order: OrderWithDetail,
  ): Promise<void> {
    // One moment for the count and the batches, or a batch expiring in between would be counted
    // as in date and then not be there to draw from.
    const now = new Date();
    const shortfall = await OrderRepository.findShortfall(
      tx,
      order.warehouseId,
      order.items,
      ({ onHand, expired }) => Math.max(0, onHand - expired),
      now,
    );

    if (shortfall) {
      throw new ShortfallError(shortfall);
    }

    for (const item of order.items) {
      await tx.inventory.update({
        where: {
          warehouseId_variantId: {
            warehouseId: order.warehouseId,
            variantId: item.variantId,
          },
        },
        data: {
          quantityOnHand: { decrement: item.quantity },
          quantityReserved: { decrement: item.quantity },
        },
      });

      // The batches must fall with the aggregate. Decrementing only quantity_on_hand leaves
      // inventory_batches claiming stock that has been sold, and expiry picking then keeps
      // choosing batches that are already empty.
      const takes = await consumeFefo(tx, order.warehouseId, item.variantId, item.quantity, {
        inDateAt: now,
      });

      // One movement per batch, so a recall can answer which orders received a given batch.
      for (const take of takes) {
        await tx.stockMovement.create({
          data: {
            warehouse: { connect: { id: order.warehouseId } },
            variant: { connect: { id: item.variantId } },
            ...(take.batchId ? { batch: { connect: { id: take.batchId } } } : {}),
            delta: -take.quantity,
            reason: StockMovementReason.SALE,
            note: `Dispatched on order ${order.orderNumber}`,
            referenceType: 'Order',
            referenceId: order.id,
          },
        });
      }
    }

    await tx.stockReservation.updateMany({
      where: { referenceType: 'Order', referenceId: order.id, releasedAt: null },
      data: { releasedAt: new Date() },
    });
  }

  /**
   * The hold goes back.
   *
   * Only when it was still held: an order cancelled after dispatch has already had its stock
   * decremented, so releasing a reservation that no longer exists would inflate availability.
   */
  private static async releaseStock(
    tx: Prisma.TransactionClient,
    order: OrderWithDetail,
    from: OrderStatus,
  ): Promise<void> {
    const stillHeld = from !== OrderStatus.DISPATCHED && from !== OrderStatus.DELIVERED;

    if (!stillHeld) {
      return;
    }

    for (const item of order.items) {
      await tx.inventory.update({
        where: {
          warehouseId_variantId: {
            warehouseId: order.warehouseId,
            variantId: item.variantId,
          },
        },
        data: { quantityReserved: { decrement: item.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          warehouse: { connect: { id: order.warehouseId } },
          variant: { connect: { id: item.variantId } },
          delta: 0,
          reason: StockMovementReason.RELEASED,
          note: `Hold released on order ${order.orderNumber}`,
          referenceType: 'Order',
          referenceId: order.id,
        },
      });
    }

    await tx.stockReservation.updateMany({
      where: { referenceType: 'Order', referenceId: order.id, releasedAt: null },
      data: { releasedAt: new Date() },
    });
  }

  /**
   * Whether the order still holds its stock: some unreleased reservation runs past now.
   * `null` means the read failed, so a caller never mistakes a fault for a lapsed hold.
   */
  async holdActive(orderId: string): Promise<boolean | null> {
    try {
      const live = await this.prisma.stockReservation.count({
        where: {
          referenceType: OrderConstants.HoldReferenceType,
          referenceId: orderId,
          releasedAt: null,
          expiresAt: { gt: new Date() },
        },
      });

      return live > 0;
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in OrderRepository.holdActive',
      );
      return null;
    }
  }

  /**
   * Whether any online charge on the order has been CAPTURED: money is already held for it.
   * `null` means the read failed, so a caller never mistakes a fault for "no charge".
   */
  async hasCapturedCharge(orderId: string): Promise<boolean | null> {
    try {
      const captured = await this.prisma.paymentTransaction.count({
        where: {
          orderId,
          method: { not: PaymentMethod.CASH_ON_DELIVERY },
          direction: PaymentDirection.CHARGE,
          status: PaymentTransactionStatus.CAPTURED,
        },
      });

      return captured > 0;
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in OrderRepository.hasCapturedCharge',
      );
      return null;
    }
  }

  /**
   * How much of the order's online money is on its way back to the customer, in poysha: refunds the
   * provider has not finished, and money the sweep is about to refund. Zero when there is none. `null`
   * means the read failed, so a caller never mistakes a fault for "nothing is coming back".
   */
  async findRefundOnItsWay(orderId: string): Promise<bigint | null> {
    try {
      const [row] = await this.prisma.$queryRaw<{ coming_back_poysha: bigint }[]>(
        comingBackQuery(orderId),
      );

      return row ? BigInt(row.coming_back_poysha) : 0n;
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in OrderRepository.findRefundOnItsWay',
      );
      return null;
    }
  }

  /**
   * Moves a PLACED online order to cash on delivery, stretches its stock hold to `holdUntil`,
   * and records the switch, in one transaction.
   *
   * The swap is conditional on the order still being a PLACED online order, so a payment that
   * confirmed it, a cancel, or a second switch gets {@link TRANSITION_STALE} and nothing else
   * is written. Touches only the order row, its reservations and its event: never a payment
   * attempt. An attempt still open then settles through `captureAttempt`, which pays the order
   * with it as long as the rider has not set out.
   *
   * Lock order: the order row (the conditional update), then the reservations. `captureAttempt`
   * locks the attempt row and then the order row, so the two meet only on the order row and
   * cannot wait on each other in a cycle.
   */
  async switchToCod(
    orderId: string,
    holdUntil: Date,
  ): Promise<OrderWithDetail | typeof TRANSITION_STALE | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const swapped = await tx.order.updateMany({
          where: {
            id: orderId,
            status: OrderStatus.PLACED,
            paymentMethod: { not: PaymentMethod.CASH_ON_DELIVERY },
          },
          data: { paymentMethod: PaymentMethod.CASH_ON_DELIVERY },
        });

        if (swapped.count === 0) {
          return TRANSITION_STALE;
        }

        // Forwards only: a hold that already runs longer is left alone.
        await tx.stockReservation.updateMany({
          where: {
            referenceType: OrderConstants.HoldReferenceType,
            referenceId: orderId,
            releasedAt: null,
            expiresAt: { lt: holdUntil },
          },
          data: { expiresAt: holdUntil },
        });

        await tx.orderEvent.create({
          data: {
            orderId,
            fromStatus: OrderStatus.PLACED,
            toStatus: OrderStatus.PLACED,
            actorId: null,
            note: OrderConstants.SwitchedToCodNote,
          },
        });

        return await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: orderInclude,
        });
      });
    } catch (error) {
      this.logger.error(
        { err: error, orderId },
        'Exception occurred in OrderRepository.switchToCod',
      );
      return null;
    }
  }

  /**
   * Orders whose stock hold has outlived its window while the order is still open.
   *
   * Only PLACED and CONFIRMED qualify: once an order is PICKING or beyond, staff are working
   * it and the hold is doing its job however long it has been. Terminal orders have already
   * released their stock. Paid orders are excluded too: money has been taken for them.
   */
  async findExpiredHolds(): Promise<OrderWithDetail[] | null> {
    try {
      // The filters live in this query, not after it. `reference_id` is polymorphic text with no
      // foreign key, so the join needs the cast; and a paid CONFIRMED order keeps an expired,
      // unreleased hold until dispatch, so filtering after the limit would let those fill the
      // window and starve the genuinely abandoned orders behind them. Every enum and the reference
      // type is a bound parameter (enums compared as text), so a rename cannot silently match
      // nothing and stop the sweep.
      const holds = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT o.id
        FROM stock_reservations r
        JOIN orders o ON o.id::text = r.reference_id
        WHERE r.reference_type = ${OrderConstants.HoldReferenceType}
          AND r.released_at IS NULL
          AND r.expires_at < ${new Date()}
          AND o.status::text IN (${OrderStatus.PLACED}, ${OrderStatus.CONFIRMED})
          AND o.payment_status::text <> ${PaymentStatus.PAID}
        GROUP BY o.id
        ORDER BY MIN(r.expires_at), o.id
        LIMIT ${OrderConstants.ExpiredHoldBatchSize}`;

      if (holds.length === 0) {
        return [];
      }

      return await this.prisma.order.findMany({
        where: {
          id: { in: holds.map((hold) => hold.id) },
          status: { in: [OrderStatus.PLACED, OrderStatus.CONFIRMED] },
          // A paid order is never abandoned. Cancelling it here would release the stock and
          // keep the customer's money, and nothing downstream would refund it.
          paymentStatus: { not: PaymentStatus.PAID },
        },
        include: orderInclude,
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in OrderRepository.findExpiredHolds');
      return null;
    }
  }
}
