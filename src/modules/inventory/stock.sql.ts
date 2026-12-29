import { Prisma } from '../../infra/prisma/prisma-client';
import { InventoryConstants } from './inventory.constants';

/**
 * The stock rules in SQL, for lists that filter and count in the database. Used here and by the
 * dashboard, so a number there and the list it leads to cannot disagree. They read `inventory`
 * under the alias `i`, its variant under `v`, its product under `p` and its warehouse under `w`.
 */

/** Joins each stock line to its expired units, as `x`. The rules below need it. */
export const joinExpiredUnits = (now: Date): Prisma.Sql => Prisma.sql`LEFT JOIN (
  SELECT b.warehouse_id, b.variant_id, SUM(b.quantity)::int AS units
  FROM inventory_batches b
  WHERE b.quantity > 0 AND b.expires_at <= ${now}
  GROUP BY b.warehouse_id, b.variant_id
) x ON x.warehouse_id = i.warehouse_id AND x.variant_id = i.variant_id`;

/** What a customer can still buy: the same rule as `sellableUnits` in sellable-stock.ts. */
export const availableUnits = (): Prisma.Sql =>
  Prisma.sql`GREATEST(i.quantity_on_hand - COALESCE(x.units, 0) - i.quantity_reserved, 0)`;

export const isOutOfStock = (): Prisma.Sql => Prisma.sql`${availableUnits()} = 0`;

/** Running low but not out. A level of 0 is never reached, which is how the alert is turned off. */
export const isLowStock = (): Prisma.Sql => Prisma.sql`(${availableUnits()} > 0
  AND ${availableUnits()} <= COALESCE(i.reorder_level, ${InventoryConstants.DefaultLowStockLevel}::int))`;

/** Whether customers can see it. A draft, or a pack switched off, has no published product. */
export const isOnSale = (now: Date): Prisma.Sql =>
  Prisma.sql`((v.is_active AND p.is_active AND p.published_at <= ${now}) IS TRUE)`;

/** Every word must appear in the product's name, in either language, the pack's name or the SKU. */
export const matchesSearch = (search: string): Prisma.Sql => {
  const words = search.split(/\s+/).filter(Boolean);
  const matches = words.map(
    (word) =>
      Prisma.sql`concat_ws(' ', p.name_en, p.name_bn, v.name_en, v.sku) ILIKE ${containing(word)}`,
  );

  return matches.length === 0 ? Prisma.sql`TRUE` : Prisma.join(matches, ' AND ');
};

/** The pattern for text containing `word`. A typed `%` or `_` is a character to find. */
const containing = (word: string): string => {
  const escaped = word.replace(/[\\%_]/g, String.raw`\$&`);
  return `%${escaped}%`;
};
