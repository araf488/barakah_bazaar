import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma } from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { countedOrder, refundedPoysha, within } from '../dashboard.sql';

export interface RunningPromotionsRow {
  readonly running: number;
  readonly endingSoon: number;
}

export interface TopPromotionRow {
  readonly promotionId: string;
  readonly code: string;
  readonly redemptions: number;
  readonly discountPoysha: bigint;
  readonly salesPoysha: bigint;
}

/** What promo codes bring in and cost. Read-only; `null` when the database could not be read. */
@Injectable()
export class PromotionReportRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(PromotionReportRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** Codes that are on, begun and not over, and how many of those stop by `endingBy`. */
  async countRunning(now: Date, endingBy: Date): Promise<RunningPromotionsRow | null> {
    try {
      const begun = { isActive: true, startsAt: { lte: now } };
      const [running, endingSoon] = await Promise.all([
        this.prisma.promotion.count({
          where: { ...begun, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        }),
        this.prisma.promotion.count({ where: { ...begun, endsAt: { gt: now, lte: endingBy } } }),
      ]);

      return { running, endingSoon };
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PromotionReportRepository.countRunning',
      );
      return null;
    }
  }

  /** The codes most used on orders placed in the period, leaving out orders that fell through. */
  async findTop(from: Date, to: Date, take: number): Promise<TopPromotionRow[] | null> {
    try {
      return await this.prisma.$queryRaw<TopPromotionRow[]>(Prisma.sql`
        SELECT c.id::text AS "promotionId", c.code, COUNT(*)::int AS redemptions,
          SUM(r.discount_poysha)::bigint AS "discountPoysha",
          SUM(o.total_poysha - ${refundedPoysha()})::bigint AS "salesPoysha"
        FROM orders o
        JOIN promotion_redemptions r ON r.order_id = o.id
        JOIN promotions c ON c.id = r.promotion_id
        WHERE ${within(Prisma.sql`o.placed_at`, from, to)} AND ${countedOrder()}
        GROUP BY c.id
        ORDER BY redemptions DESC, "salesPoysha" DESC, c.code
        LIMIT ${take}`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in PromotionReportRepository.findTop');
      return null;
    }
  }
}
