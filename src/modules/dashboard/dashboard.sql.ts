import {
  OrderStatus,
  PaymentDirection,
  PaymentMethod,
  PaymentStatus,
  PaymentTransactionStatus,
  Prisma,
} from '../../infra/prisma/prisma-client';
import { DashboardBucket } from './dashboard.constants';

/**
 * SQL shared by the dashboard queries, so "an order that counts" and "a day" mean the same thing
 * on every card. Fragments that read an order expect `orders` under the alias `o`.
 */

/** A bKash order nobody has paid. It cannot be confirmed, so it is neither a sale nor work. */
export const unpaidBkash = (): Prisma.Sql => Prisma.sql`(
  o.payment_method::text = ${PaymentMethod.BKASH}
  AND o.payment_status::text IN (${PaymentStatus.PENDING}, ${PaymentStatus.FAILED})
)`;

/**
 * An order that is a real sale. Left out: cancelled and refunded orders, including a full staff
 * refund, which changes only the payment status; and bKash orders nobody has paid. Cash on
 * delivery counts from the moment it is placed.
 */
export const countedOrder = (): Prisma.Sql => Prisma.sql`(
  o.status::text NOT IN (${OrderStatus.CANCELLED}, ${OrderStatus.REFUNDED})
  AND o.payment_status::text <> ${PaymentStatus.REFUNDED}
  AND NOT ${unpaidBkash()}
)`;

/** What has been given back on the order, in poysha. A partial refund leaves it `PAID`. */
export const refundedPoysha = (): Prisma.Sql => Prisma.sql`(
  SELECT COALESCE(SUM(p.amount_poysha), 0)::bigint
  FROM payment_transactions p
  WHERE p.order_id = o.id
    AND p.direction::text = ${PaymentDirection.REFUND}
    AND p.status::text = ${PaymentTransactionStatus.CAPTURED}
)`;

/** What the shelf holds less what orders have reserved. Expects `inventory` under the alias `i`. */
export const availableUnits = (): Prisma.Sql =>
  Prisma.sql`(i.quantity_on_hand - i.quantity_reserved)`;

/**
 * The Dhaka day (`YYYY-MM-DD`) or hour (`HH`) a timestamp falls in, keyed as `bucketKeys` keys them.
 *
 * Two conversions because the columns are `TIMESTAMP(3)` holding UTC: the first says so, the second
 * moves to Dhaka. One alone would shift the wrong way. No parameters: Postgres does not treat `$1`
 * in SELECT and `$2` in GROUP BY as the same expression, even when both hold the same text.
 */
export const dhakaBucket = (column: Prisma.Sql, bucket: DashboardBucket): Prisma.Sql =>
  bucket === 'hour'
    ? Prisma.sql`to_char(${column} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka', 'HH24')`
    : Prisma.sql`to_char(${column} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD')`;

/** From `from` up to but not including `to`, so two neighbouring periods never share a row. */
export const within = (column: Prisma.Sql, from: Date, to: Date): Prisma.Sql =>
  Prisma.sql`${column} >= ${from} AND ${column} < ${to}`;

/** The first rows of a list, and how many there are in all. */
export interface Counted<Row> {
  readonly total: number;
  readonly items: Row[];
}

/** Takes `COUNT(*) OVER ()`, selected as `total`, off rows that each carry it. No rows is zero. */
export const splitTotal = <Row extends { total: number }>(
  rows: readonly Row[],
): Counted<Omit<Row, 'total'>> => ({
  total: rows[0]?.total ?? 0,
  items: rows.map(({ total: _total, ...row }) => row),
});
