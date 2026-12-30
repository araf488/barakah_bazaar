import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  NotificationStatus,
  OrderStatus,
  PaymentStatus,
  Prisma,
  ReviewStatus,
} from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { HOLDABLE_STATUSES } from '../../order/order.repository';
import { HOSTED_METHODS_SQL } from '../../payment/owed.sql';
import { Counted, splitTotal, unpaidOnline } from '../dashboard.sql';

export interface SlotRow {
  readonly id: string;
  readonly label: string;
  readonly warehouse: string;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly cutoffMinutes: number;
  readonly capacity: number;
  readonly booked: number;
  readonly open: number;
}

export interface QueueRow {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly itemCount: number;
  readonly area: string;
  readonly slotLabel: string | null;
  readonly overdue: boolean;
  readonly placedAt: Date;
}

/** An order in a state since before its instant is stuck there. */
export interface ProblemCutoffs {
  readonly unconfirmedBefore: Date;
  readonly pickingBefore: Date;
  readonly dispatchedBefore: Date;
  readonly unpaidBefore: Date;
  readonly failedAfter: Date;
}

export interface ProblemCounts {
  readonly unconfirmed: number;
  readonly pickingTooLong: number;
  readonly dispatchedTooLong: number;
  readonly failedMessages: number;
  readonly unpaidOnline: number;
  /** Confirmed orders waiting for staff to approve their payment. */
  readonly heldPayments: number;
}

export interface WaitingReviews {
  readonly waiting: number;
  readonly oldestCreatedAt: Date | null;
}

/**
 * Statuses as their own enum type. Casting the column to text instead would work too, but no index
 * on it could then be used, and these reads would go through every order and message ever stored.
 */
const orderStatus = (status: OrderStatus): Prisma.Sql => Prisma.sql`${status}::"OrderStatus"`;
const messageStatus = (status: NotificationStatus): Prisma.Sql =>
  Prisma.sql`${status}::"NotificationStatus"`;

/**
 * Still in the hub, and someone can move it on: an unpaid online order cannot be confirmed, and one
 * whose payment waits for approval cannot be picked or sent out.
 */
const toSend = (): Prisma.Sql => Prisma.sql`(
  o.status IN (
    ${orderStatus(OrderStatus.PLACED)},
    ${orderStatus(OrderStatus.CONFIRMED)},
    ${orderStatus(OrderStatus.PICKING)}
  )
  AND NOT ${unpaidOnline()}
  AND o.payment_held_at IS NULL
)`;

/**
 * When the order last entered this status, which a payment recorded while it stood there does not
 * change. One with no history falls back to when it was placed.
 */
const enteredAt = (status: OrderStatus): Prisma.Sql => Prisma.sql`COALESCE((
  SELECT MAX(e.created_at) FROM order_events e
  WHERE e.order_id = o.id AND e.to_status::text = ${status}
    AND e.from_status IS DISTINCT FROM e.to_status
), o.placed_at)`;

/**
 * What needs doing now. Read-only; every method answers `null` when the database could not be read.
 * `day` is always the Dhaka date, `YYYY-MM-DD`, compared with the `DATE` column it is meant for.
 */
@Injectable()
export class TodayRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(TodayRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** Every window that runs on this weekday, earliest first, with its orders for `day`. */
  async findSlots(day: string, weekday: number): Promise<SlotRow[] | null> {
    try {
      return await this.prisma.$queryRaw<SlotRow[]>(Prisma.sql`
        SELECT s.id::text AS id, s.label_en AS label, w.name_en AS warehouse,
          s.start_minute AS "startMinute", s.end_minute AS "endMinute",
          s.cutoff_minutes AS "cutoffMinutes", s.capacity,
          (COUNT(o.id) FILTER (
            WHERE o.status::text NOT IN (${OrderStatus.CANCELLED}, ${OrderStatus.REFUNDED})
          ))::int AS booked,
          (COUNT(o.id) FILTER (WHERE ${toSend()}))::int AS open
        FROM delivery_slots s
        JOIN warehouses w ON w.id = s.warehouse_id
        LEFT JOIN orders o ON o.delivery_slot_id = s.id AND o.delivery_date = ${day}::date
        WHERE s.is_active AND w.is_active AND ${weekday}::int = ANY(s.days_of_week)
        GROUP BY s.id, w.name_en
        ORDER BY s.start_minute, w.name_en, s.id`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayRepository.findSlots');
      return null;
    }
  }

  /**
   * Orders to send, most urgent first: overdue ones by date, then today's by slot, then those with
   * no delivery date. Orders for a later day are not due yet and are left out.
   */
  async findQueue(day: string, take: number): Promise<Counted<QueueRow> | null> {
    try {
      const rows = await this.prisma.$queryRaw<(QueueRow & { total: number })[]>(Prisma.sql`
        SELECT o.id::text AS "orderId", o.order_number AS "orderNumber",
          o.status::text AS status, o.upazila AS area, s.label_en AS "slotLabel",
          COALESCE(o.delivery_date < ${day}::date, FALSE) AS overdue, o.placed_at AS "placedAt",
          (SELECT COALESCE(SUM(i.quantity), 0)::int FROM order_items i WHERE i.order_id = o.id)
            AS "itemCount",
          (COUNT(*) OVER ())::int AS total
        FROM orders o
        LEFT JOIN delivery_slots s ON s.id = o.delivery_slot_id
        WHERE ${toSend()} AND (o.delivery_date IS NULL OR o.delivery_date <= ${day}::date)
        ORDER BY o.delivery_date ASC NULLS LAST, s.start_minute ASC NULLS LAST, o.placed_at, o.id
        LIMIT ${take}`);

      return splitTotal(rows);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayRepository.findQueue');
      return null;
    }
  }

  async countProblems(cutoffs: ProblemCutoffs): Promise<ProblemCounts | null> {
    try {
      const [counts] = await this.prisma.$queryRaw<ProblemCounts[]>(Prisma.sql`
        SELECT
          (SELECT COUNT(*)::int FROM orders o
            WHERE o.status = ${orderStatus(OrderStatus.PLACED)}
              AND o.placed_at < ${cutoffs.unconfirmedBefore}
              AND NOT ${unpaidOnline()}) AS unconfirmed,
          (SELECT COUNT(*)::int FROM orders o
            WHERE o.status = ${orderStatus(OrderStatus.PICKING)}
              AND ${enteredAt(OrderStatus.PICKING)} < ${cutoffs.pickingBefore})
            AS "pickingTooLong",
          (SELECT COUNT(*)::int FROM orders o
            WHERE o.status = ${orderStatus(OrderStatus.DISPATCHED)}
              AND ${enteredAt(OrderStatus.DISPATCHED)} < ${cutoffs.dispatchedBefore})
            AS "dispatchedTooLong",
          (SELECT COUNT(*)::int FROM notifications n
            WHERE n.status IN (
                ${messageStatus(NotificationStatus.FAILED)},
                ${messageStatus(NotificationStatus.ABANDONED)}
              )
              AND n.created_at > ${cutoffs.failedAfter}) AS "failedMessages",
          (SELECT COUNT(*)::int FROM orders o
            WHERE o.status = ${orderStatus(OrderStatus.PLACED)}
              AND o.payment_method::text IN (${HOSTED_METHODS_SQL})
              AND o.payment_status::text = ${PaymentStatus.PENDING}
              AND o.placed_at < ${cutoffs.unpaidBefore}) AS "unpaidOnline",
          (SELECT COUNT(*)::int FROM orders o
            WHERE o.status IN (${Prisma.join(HOLDABLE_STATUSES.map(orderStatus))})
              AND o.payment_held_at IS NOT NULL) AS "heldPayments"`);

      return counts;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayRepository.countProblems');
      return null;
    }
  }

  async findWaitingReviews(): Promise<WaitingReviews | null> {
    try {
      const found = await this.prisma.review.aggregate({
        where: { status: ReviewStatus.PENDING },
        _count: { _all: true },
        _min: { createdAt: true },
      });

      return { waiting: found._count._all, oldestCreatedAt: found._min.createdAt };
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayRepository.findWaitingReviews');
      return null;
    }
  }
}
