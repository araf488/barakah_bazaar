import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma } from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { availableUnits, Counted, splitTotal } from '../dashboard.sql';

interface StockLine {
  readonly productId: string;
  readonly name: string;
  readonly variant: string;
  readonly warehouse: string;
}

export interface StockLevelRow extends StockLine {
  readonly available: number;
}

export interface ExpiringRow extends StockLine {
  readonly quantity: number;
  readonly expiresAt: Date;
}

const AVAILABLE = availableUnits();

/**
 * Stock that needs attention, per hub. Read-only; every method answers `null` when the database
 * could not be read.
 */
@Injectable()
export class StockRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(StockRepository.name) private readonly logger: PinoLogger,
  ) {}

  async findOutOfStock(now: Date, take: number): Promise<Counted<StockLevelRow> | null> {
    try {
      const level = Prisma.sql`${AVAILABLE} <= 0`;
      return await this.levels(level, Prisma.sql`p.name_en`, now, take);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockRepository.findOutOfStock');
      return null;
    }
  }

  /** Lowest first. `defaultLevel` is what counts as low where no reorder level has been set. */
  async findLow(
    now: Date,
    defaultLevel: number,
    take: number,
  ): Promise<Counted<StockLevelRow> | null> {
    try {
      const level = Prisma.sql`${AVAILABLE} > 0
        AND ${AVAILABLE} <= COALESCE(i.reorder_level, ${defaultLevel}::int)`;
      return await this.levels(level, Prisma.sql`${AVAILABLE}, p.name_en`, now, take);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockRepository.findLow');
      return null;
    }
  }

  /**
   * Batches with units left that expire by `until`, soonest first. Ones already expired are in:
   * they are the most urgent to take off the shelf. So are unpublished products, for the same reason.
   */
  async findExpiring(until: Date, take: number): Promise<Counted<ExpiringRow> | null> {
    try {
      const rows = await this.prisma.$queryRaw<(ExpiringRow & { total: number })[]>(Prisma.sql`
        SELECT p.id::text AS "productId", p.name_en AS name, v.name_en AS variant,
          w.name_en AS warehouse, b.quantity, b.expires_at AS "expiresAt",
          (COUNT(*) OVER ())::int AS total
        FROM inventory_batches b
        JOIN product_variants v ON v.id = b.variant_id
        JOIN products p ON p.id = v.product_id
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE b.quantity > 0 AND b.expires_at <= ${until} AND w.is_active
        ORDER BY b.expires_at, p.name_en, b.id
        LIMIT ${take}`);

      return splitTotal(rows);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockRepository.findExpiring');
      return null;
    }
  }

  /** Only what customers can see on sale: a draft that has run out is nobody's problem yet. */
  private async levels(
    level: Prisma.Sql,
    order: Prisma.Sql,
    now: Date,
    take: number,
  ): Promise<Counted<StockLevelRow>> {
    const rows = await this.prisma.$queryRaw<(StockLevelRow & { total: number })[]>(Prisma.sql`
      SELECT p.id::text AS "productId", p.name_en AS name, v.name_en AS variant,
        w.name_en AS warehouse, ${AVAILABLE}::int AS available, (COUNT(*) OVER ())::int AS total
      FROM inventory i
      JOIN product_variants v ON v.id = i.variant_id
      JOIN products p ON p.id = v.product_id
      JOIN warehouses w ON w.id = i.warehouse_id
      WHERE ${level} AND v.is_active AND w.is_active AND p.is_active AND p.published_at <= ${now}
      ORDER BY ${order}, i.id
      LIMIT ${take}`);

    return splitTotal(rows);
  }
}
