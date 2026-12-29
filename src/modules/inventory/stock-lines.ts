import { Prisma } from '../../infra/prisma/prisma-client';
import { StockLineDto } from './dto/inventory.dto';
import { availableUnits, isLowStock, isOnSale, joinExpiredUnits } from './stock.sql';

/** Which part of the lines to read, and in what order. Fragments use the aliases of stock.sql.ts. */
export interface StockLineSelection {
  readonly where: Prisma.Sql;
  readonly orderBy: Prisma.Sql;
  readonly take: number;
  readonly skip: number;
}

/** Lines, their variant, product, hub and expired units. `n.at` is the earliest expiry on the shelf. */
const from = (now: Date): Prisma.Sql => Prisma.sql`
  FROM inventory i
  JOIN product_variants v ON v.id = i.variant_id
  JOIN products p ON p.id = v.product_id
  JOIN warehouses w ON w.id = i.warehouse_id
  ${joinExpiredUnits(now)}
  LEFT JOIN LATERAL (
    SELECT MIN(b.expires_at) AS at
    FROM inventory_batches b
    WHERE b.warehouse_id = i.warehouse_id AND b.variant_id = i.variant_id AND b.quantity > 0
  ) n ON TRUE`;

export const readStockLines = async (
  client: Prisma.TransactionClient,
  { where, orderBy, take, skip }: StockLineSelection,
  now: Date,
): Promise<StockLineDto[]> =>
  await client.$queryRaw<StockLineDto[]>(Prisma.sql`
    SELECT p.id::text AS "productId", p.name_en AS "productNameEn", v.id::text AS "variantId",
      v.sku, v.name_en AS "variantNameEn", w.id::text AS "warehouseId", w.code AS "warehouseCode",
      w.name_en AS "warehouseNameEn", ${isOnSale(now)} AS "isOnSale",
      i.quantity_on_hand AS "quantityOnHand", i.quantity_reserved AS "quantityReserved",
      COALESCE(x.units, 0) AS "quantityExpired", ${availableUnits()} AS "quantityAvailable",
      i.reorder_level AS "reorderLevel", ${isLowStock()} AS "isLow", n.at AS "nextExpiryAt"
    ${from(now)}
    WHERE ${where}
    ORDER BY ${orderBy}, i.id
    LIMIT ${take} OFFSET ${skip}`);

/** How many lines there are in all. Asked apart, so a page past the end still knows the total. */
export const countStockLines = async (
  client: Prisma.TransactionClient,
  where: Prisma.Sql,
  now: Date,
): Promise<number> => {
  const [{ total }] = await client.$queryRaw<{ total: number }[]>(
    Prisma.sql`SELECT COUNT(*)::int AS total ${from(now)} WHERE ${where}`,
  );

  return total;
};

/** One hub's line for one variant, which must exist. */
export const readStockLine = async (
  client: Prisma.TransactionClient,
  warehouseId: string,
  variantId: string,
): Promise<StockLineDto> => {
  const [line] = await readStockLines(
    client,
    {
      where: Prisma.sql`i.warehouse_id = ${warehouseId}::uuid AND i.variant_id = ${variantId}::uuid`,
      orderBy: Prisma.sql`w.code`,
      take: 1,
      skip: 0,
    },
    new Date(),
  );

  return line;
};
