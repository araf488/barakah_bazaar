import {
  OrderStatus,
  PaymentDirection,
  PaymentStatus,
  PaymentTransactionStatus,
  Prisma,
} from '../../infra/prisma/prisma-client';
import { HOSTED_PAYMENT_METHODS } from './hosted-payment';

/**
 * What an order's online money adds up to. Plain SQL with no Nest and no order import, so the order
 * module may read it although the payment module already depends on orders.
 */

/** Every online method, for an `IN (…)` over the ledger or the orders. */
export const HOSTED_METHODS_SQL = Prisma.join(HOSTED_PAYMENT_METHODS);

/**
 * Order statuses in which a paid online order keeps its money: spec §6 "CONFIRMED-or-later".
 * PLACED has not been paid for yet, and CANCELLED never keeps anything.
 */
const KEPT_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PICKING,
  OrderStatus.DISPATCHED,
  OrderStatus.DELIVERED,
  OrderStatus.REFUNDED,
];

/**
 * The §6 net per order (`hosted`) and what each order is owed (`owing`), shared by every query about
 * money to give back, so no two of them can compute owed differently. `net_poysha` already takes off
 * refunds still PENDING; `pending_poysha` says how much of it they are.
 */
export const owingCte = (): Prisma.Sql => Prisma.sql`
      WITH hosted AS (
        SELECT p.order_id,
          SUM(CASE WHEN p.direction::text = ${PaymentDirection.CHARGE} THEN p.amount_poysha ELSE 0 END)
            - SUM(CASE WHEN p.direction::text = ${PaymentDirection.REFUND} THEN p.amount_poysha ELSE 0 END)
            AS net_poysha,
          SUM(CASE WHEN p.status::text = ${PaymentTransactionStatus.PENDING} THEN p.amount_poysha ELSE 0 END)
            AS pending_poysha
        FROM payment_transactions p
        WHERE p.method::text IN (${HOSTED_METHODS_SQL})
          AND (p.status::text = ${PaymentTransactionStatus.CAPTURED}
            OR (p.direction::text = ${PaymentDirection.REFUND}
              AND p.status::text = ${PaymentTransactionStatus.PENDING}))
        GROUP BY p.order_id
      )
      , owing AS (
        SELECT o.id AS order_id,
          o.status::text = ${OrderStatus.CANCELLED} AS cancelled,
          (b.net_poysha - CASE
            WHEN o.status::text IN (${Prisma.join([...KEPT_ORDER_STATUSES])})
              AND o.payment_method::text IN (${HOSTED_METHODS_SQL})
              AND o.payment_status::text = ${PaymentStatus.PAID}
            THEN o.total_poysha ELSE 0 END)::bigint AS owed_poysha,
          b.pending_poysha::bigint AS pending_poysha,
          (o.payment_method::text IN (${HOSTED_METHODS_SQL})
            AND o.payment_status::text = ${PaymentStatus.PAID}
            AND b.net_poysha <= 0) AS emptied
        FROM hosted b
        JOIN orders o ON o.id = b.order_id
      )`;

/**
 * How much of one order's online money is on its way back: refunds started and not finished, and what
 * the next sweep will start refunding. No row when the order never took money online.
 */
export const comingBackQuery = (orderId: string): Prisma.Sql => Prisma.sql`
      ${owingCte()}
      SELECT (w.pending_poysha + GREATEST(w.owed_poysha, 0))::bigint AS coming_back_poysha
      FROM owing w WHERE w.order_id = ${orderId}::uuid`;
