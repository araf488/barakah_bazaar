import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { StockLineDto, StockQueryDto } from './dto/inventory.dto';
import { StockBatchQueryDto, StockHistoryQueryDto, StockVariantDto } from './dto/stock-read.dto';
import { InventoryConstants } from './inventory.constants';
import { countStockLines, readStockLines } from './stock-lines';
import { isLowStock, isOnSale, isOutOfStock, matchesSearch } from './stock.sql';

const MS_PER_DAY = 86_400_000;

export interface Page<Row> {
  readonly items: Row[];
  readonly total: number;
}

const productSelect = {
  id: true,
  nameEn: true,
  storageType: true,
  isPerishable: true,
  shelfLifeHours: true,
  isActive: true,
  publishedAt: true,
  variants: {
    select: { id: true, sku: true, nameEn: true, isActive: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ProductSelect;

export interface ProductStock {
  readonly product: Prisma.ProductGetPayload<{ select: typeof productSelect }>;
  readonly lines: StockLineDto[];
}

const whereabouts = {
  variant: { select: { sku: true, nameEn: true } },
  warehouse: { select: { code: true } },
} as const;

const movementInclude = {
  ...whereabouts,
  batch: { select: { batchCode: true } },
} satisfies Prisma.StockMovementInclude;

export type BatchRow = Prisma.InventoryBatchGetPayload<{ include: typeof whereabouts }>;
export type MovementRow = Prisma.StockMovementGetPayload<{ include: typeof movementInclude }> & {
  readonly actorName: string | null;
};

/**
 * What the stock pages read. Every method answers `null` when the database could not be read, and
 * `undefined` when there is no such row.
 */
@Injectable()
export class StockReadRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(StockReadRepository.name) private readonly logger: PinoLogger,
  ) {}

  async findPage(query: StockQueryDto): Promise<Page<StockLineDto> | null> {
    try {
      const now = new Date();
      const where = StockReadRepository.filterLines(query, now);
      const orderBy =
        query.expiringWithinDays === undefined
          ? Prisma.sql`"quantityAvailable", p.name_en`
          : Prisma.sql`n.at, p.name_en`;

      const [items, total] = await Promise.all([
        readStockLines(this.prisma, { where, orderBy, take: query.limit, skip: query.skip }, now),
        countStockLines(this.prisma, where, now),
      ]);

      return { items, total };
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockReadRepository.findPage');
      return null;
    }
  }

  /** A product with all its packs, and a line for each hub that has ever stocked one. */
  async findProduct(productId: string): Promise<ProductStock | null | undefined> {
    try {
      const product = await this.prisma.product.findUnique({
        where: { id: productId },
        select: productSelect,
      });

      if (!product) {
        return undefined;
      }

      const lines = await readStockLines(
        this.prisma,
        {
          where: Prisma.sql`p.id = ${productId}::uuid`,
          orderBy: Prisma.sql`v.created_at, v.id, w.code`,
          take: InventoryConstants.MaxProductLines,
          skip: 0,
        },
        new Date(),
      );

      return { product, lines };
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadRepository.findProduct',
      );
      return null;
    }
  }

  /** Batches in the order they will be sold, or the used-up ones, latest delivery first. */
  async findBatches(productId: string, query: StockBatchQueryDto): Promise<Page<BatchRow> | null> {
    try {
      const isEmpty = query.state === 'empty';
      const where: Prisma.InventoryBatchWhereInput = {
        ...StockReadRepository.ofProduct(productId, query),
        quantity: isEmpty ? 0 : { gt: 0 },
      };
      const orderBy: Prisma.InventoryBatchOrderByWithRelationInput[] = isEmpty
        ? [{ receivedAt: 'desc' }, { id: 'desc' }]
        : [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }, { id: 'asc' }];

      const [items, total] = await this.prisma.$transaction([
        this.prisma.inventoryBatch.findMany({
          where,
          include: whereabouts,
          orderBy,
          skip: query.skip,
          take: query.limit,
        }),
        this.prisma.inventoryBatch.count({ where }),
      ]);

      return { items, total };
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadRepository.findBatches',
      );
      return null;
    }
  }

  /**
   * What changed the count, newest first. Holds taken and released by orders are left out: they
   * move nothing, and would bury the changes staff are looking for.
   */
  async findMovements(
    productId: string,
    query: StockHistoryQueryDto,
  ): Promise<Page<MovementRow> | null> {
    try {
      const where: Prisma.StockMovementWhereInput = {
        ...StockReadRepository.ofProduct(productId, query),
        delta: { not: 0 },
      };

      const [rows, total] = await this.prisma.$transaction([
        this.prisma.stockMovement.findMany({
          where,
          include: movementInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: query.skip,
          take: query.limit,
        }),
        this.prisma.stockMovement.count({ where }),
      ]);
      const names = await this.findNames(rows.map((row) => row.actorId));

      return {
        items: rows.map((row) => ({ ...row, actorName: names.get(row.actorId ?? '') ?? null })),
        total,
      };
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in StockReadRepository.findMovements',
      );
      return null;
    }
  }

  /** Packs a delivery can be booked for, drafts included: stock often arrives before the launch. */
  async searchVariants(search: string, take: number): Promise<StockVariantDto[] | null> {
    try {
      return await this.prisma.$queryRaw<StockVariantDto[]>(Prisma.sql`
        SELECT v.id::text AS "variantId", v.sku, v.name_en AS "variantNameEn",
          p.id::text AS "productId", p.name_en AS "productNameEn",
          p.storage_type::text AS "storageType", p.is_perishable AS "isPerishable",
          p.shelf_life_hours AS "shelfLifeHours"
        FROM product_variants v
        JOIN products p ON p.id = v.product_id
        WHERE v.is_active AND p.is_active AND ${matchesSearch(search)}
        ORDER BY p.name_en, v.created_at, v.id
        LIMIT ${take}`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StockReadRepository.searchVariants');
      return null;
    }
  }

  /**
   * `level` counts what the dashboard counts: only what is on sale in an open hub. A draft that
   * has run out, or a hub that is closed, is not a shortage.
   */
  private static filterLines(query: StockQueryDto, now: Date): Prisma.Sql {
    const { warehouseId, search, level, expiringWithinDays } = query;
    const filters = [Prisma.sql`TRUE`];

    if (warehouseId) {
      filters.push(Prisma.sql`i.warehouse_id = ${warehouseId}::uuid`);
    }
    if (search) {
      filters.push(matchesSearch(search));
    }
    if (level) {
      const reached = level === 'out' ? isOutOfStock() : isLowStock();
      filters.push(Prisma.sql`${reached} AND ${isOnSale(now)} AND w.is_active`);
    }
    if (expiringWithinDays !== undefined) {
      const until = new Date(now.getTime() + expiringWithinDays * MS_PER_DAY);
      filters.push(Prisma.sql`n.at <= ${until}`);
    }

    return Prisma.join(filters, ' AND ');
  }

  private static ofProduct(
    productId: string,
    { warehouseId, variantId }: StockHistoryQueryDto,
  ): { variant: { productId: string }; warehouseId?: string; variantId?: string } {
    return {
      variant: { productId },
      ...(warehouseId ? { warehouseId } : {}),
      ...(variantId ? { variantId } : {}),
    };
  }

  private async findNames(ids: readonly (string | null)[]): Promise<Map<string, string | null>> {
    const known = [...new Set(ids.filter((id): id is string => id !== null))];

    if (known.length === 0) {
      return new Map();
    }

    const users = await this.prisma.user.findMany({
      where: { id: { in: known } },
      select: { id: true, fullName: true },
    });

    return new Map(users.map(({ id, fullName }) => [id, fullName]));
  }
}
