import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma, ReviewStatus } from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { availableUnits, Counted, countedOrder, splitTotal, within } from '../dashboard.sql';
import { Period } from '../period';

export interface TopProductRow {
  readonly productId: string;
  readonly name: string;
  readonly units: number;
  readonly previousUnits: number;
  readonly salesPoysha: bigint;
  readonly previousSalesPoysha: bigint;
}

export interface CategoryRow {
  readonly categoryId: string;
  readonly name: string;
  readonly salesPoysha: bigint;
}

export interface NotSellingRow {
  readonly productId: string;
  readonly name: string;
  readonly available: number;
}

export interface RatingsRow {
  /** Null when there are none. */
  readonly average: number | null;
  readonly count: number;
}

export interface LowRatingRow {
  readonly reviewId: string;
  readonly productName: string;
  readonly rating: number;
  readonly title: string | null;
}

const PLACED_AT = Prisma.sql`o.placed_at`;

/** Order lines with their product. Follows `FROM orders o`. */
const LINES = Prisma.sql`
  JOIN order_items l ON l.order_id = o.id
  JOIN product_variants v ON v.id = l.variant_id
  JOIN products p ON p.id = v.product_id`;

/**
 * What sells, what does not, and how it is rated. Line totals are before order-level discounts and
 * partial refunds, which are not recorded per line. Read-only; `null` when the database could not
 * be read.
 */
@Injectable()
export class CatalogReportRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(CatalogReportRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** The period's best sellers by sales, each with its own figures for the period before. */
  async findTopProducts(period: Period, take: number): Promise<TopProductRow[] | null> {
    try {
      const current = within(PLACED_AT, period.from, period.to);
      const previous = within(PLACED_AT, period.previousFrom, period.previousTo);
      const units = (when: Prisma.Sql): Prisma.Sql =>
        Prisma.sql`COALESCE(SUM(l.quantity) FILTER (WHERE ${when}), 0)::int`;
      const sales = (when: Prisma.Sql): Prisma.Sql =>
        Prisma.sql`COALESCE(SUM(l.line_total_poysha) FILTER (WHERE ${when}), 0)::bigint`;

      return await this.prisma.$queryRaw<TopProductRow[]>(Prisma.sql`
        SELECT p.id::text AS "productId", p.name_en AS name,
          ${units(current)} AS units, ${units(previous)} AS "previousUnits",
          ${sales(current)} AS "salesPoysha", ${sales(previous)} AS "previousSalesPoysha"
        FROM orders o ${LINES}
        WHERE ((${current}) OR (${previous})) AND ${countedOrder()}
        GROUP BY p.id
        HAVING COUNT(*) FILTER (WHERE ${current}) > 0
        ORDER BY "salesPoysha" DESC, units DESC, p.name_en, p.id
        LIMIT ${take}`);
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CatalogReportRepository.findTopProducts',
      );
      return null;
    }
  }

  async findTopCategories(from: Date, to: Date, take: number): Promise<CategoryRow[] | null> {
    try {
      return await this.prisma.$queryRaw<CategoryRow[]>(Prisma.sql`
        SELECT g.id::text AS "categoryId", g.name_en AS name,
          SUM(l.line_total_poysha)::bigint AS "salesPoysha"
        FROM orders o ${LINES}
        JOIN categories g ON g.id = p.category_id
        WHERE ${within(PLACED_AT, from, to)} AND ${countedOrder()}
        GROUP BY g.id
        ORDER BY "salesPoysha" DESC, g.name_en, g.id
        LIMIT ${take}`);
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CatalogReportRepository.findTopCategories',
      );
      return null;
    }
  }

  /** Products on sale with stock that nobody has bought since `since`, the most stock first. */
  async findNotSelling(
    since: Date,
    now: Date,
    take: number,
  ): Promise<Counted<NotSellingRow> | null> {
    try {
      // A hub that has promised more than it holds must not cancel out another hub's stock.
      const available = Prisma.sql`SUM(GREATEST(${availableUnits()}, 0))::int`;
      const rows = await this.prisma.$queryRaw<(NotSellingRow & { total: number })[]>(Prisma.sql`
        SELECT s.id::text AS "productId", s.name_en AS name, ${available} AS available,
          (COUNT(*) OVER ())::int AS total
        FROM products s
        JOIN product_variants sv ON sv.product_id = s.id AND sv.is_active
        JOIN inventory i ON i.variant_id = sv.id
        JOIN warehouses w ON w.id = i.warehouse_id AND w.is_active
        WHERE s.is_active AND s.published_at <= ${now} AND s.id NOT IN (
          SELECT v.product_id
          FROM orders o
          JOIN order_items l ON l.order_id = o.id
          JOIN product_variants v ON v.id = l.variant_id
          WHERE ${within(PLACED_AT, since, now)} AND ${countedOrder()}
        )
        GROUP BY s.id
        HAVING ${available} > 0
        ORDER BY available DESC, s.name_en, s.id
        LIMIT ${take}`);

      return splitTotal(rows);
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CatalogReportRepository.findNotSelling',
      );
      return null;
    }
  }

  async summariseRatings(from: Date, to: Date): Promise<RatingsRow | null> {
    try {
      const { _avg, _count } = await this.prisma.review.aggregate({
        where: { status: ReviewStatus.PUBLISHED, createdAt: { gte: from, lt: to } },
        _avg: { rating: true },
        _count: true,
      });

      return { average: _avg.rating, count: _count };
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CatalogReportRepository.summariseRatings',
      );
      return null;
    }
  }

  /** Published reviews of `highest` stars or fewer, newest first. */
  async findLowRatings(
    from: Date,
    to: Date,
    highest: number,
    take: number,
  ): Promise<LowRatingRow[] | null> {
    try {
      const rows = await this.prisma.review.findMany({
        where: {
          status: ReviewStatus.PUBLISHED,
          createdAt: { gte: from, lt: to },
          rating: { lte: highest },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
        select: { id: true, rating: true, title: true, product: { select: { nameEn: true } } },
      });

      return rows.map(({ id, rating, title, product }) => ({
        reviewId: id,
        productName: product.nameEn,
        rating,
        title,
      }));
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CatalogReportRepository.findLowRatings',
      );
      return null;
    }
  }
}
