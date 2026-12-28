import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma, StockMovementReason } from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { OrderConstants } from '../../order/order.constants';
import { countedOrder, refundedPoysha, within } from '../dashboard.sql';

export interface ProfitRow {
  readonly revenuePoysha: bigint;
  readonly costPoysha: bigint;
  /** Units on the orders delivered. */
  readonly units: number;
  /** Of those, the ones that came off a batch with a purchase cost. */
  readonly costedUnits: number;
}

/** What delivered orders brought in and cost. Read-only; `null` when the read failed. */
@Injectable()
export class ProfitRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(ProfitRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The orders delivered from `from` up to `to`. Dispatch writes one negative SALE movement per
   * batch an order drew on, which is how its units find their cost. Units are counted from the
   * order's own lines, so an order with no such movement lowers the coverage.
   */
  async summarise(from: Date, to: Date): Promise<ProfitRow | null> {
    try {
      const [row] = await this.prisma.$queryRaw<ProfitRow[]>(Prisma.sql`
        WITH delivered AS (
          SELECT o.id, o.subtotal_poysha - o.discount_poysha - ${refundedPoysha()} AS revenue
          FROM orders o
          WHERE ${within(Prisma.sql`o.delivered_at`, from, to)} AND ${countedOrder()}
        ), costed AS (
          SELECT -m.delta AS units, b.unit_cost_poysha AS unit_cost
          FROM delivered d
          JOIN stock_movements m
            ON m.reference_id = d.id::text
            AND m.reference_type = ${OrderConstants.HoldReferenceType}
            AND m.reason::text = ${StockMovementReason.SALE}
          JOIN inventory_batches b ON b.id = m.batch_id AND b.unit_cost_poysha IS NOT NULL
        )
        SELECT
          (SELECT COALESCE(SUM(revenue), 0)::bigint FROM delivered) AS "revenuePoysha",
          (SELECT COALESCE(SUM(units * unit_cost), 0)::bigint FROM costed) AS "costPoysha",
          (SELECT COALESCE(SUM(l.quantity), 0)::int
            FROM order_items l JOIN delivered d ON d.id = l.order_id) AS units,
          (SELECT COALESCE(SUM(units), 0)::int FROM costed) AS "costedUnits"`);

      return row;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in ProfitRepository.summarise');
      return null;
    }
  }
}
