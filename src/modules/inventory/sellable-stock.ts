import { Prisma } from '../../infra/prisma/prisma-client';

/** What one hub holds of one variant. */
export interface StockLevels {
  readonly onHand: number;
  /** Promised to orders that have not left yet. */
  readonly reserved: number;
  /** On the shelf, in batches past their expiry. */
  readonly expired: number;
}

/** What one hub can still sell of one variant. */
export interface SellableStock {
  readonly warehouseId: string;
  readonly variantId: string;
  readonly units: number;
}

export const stockKey = (warehouseId: string, variantId: string): string =>
  `${warehouseId}:${variantId}`;

/**
 * Units a customer can still buy.
 *
 * Units in no batch count as in date: they carry no expiry to judge them by. Never negative, so a
 * hub whose reserved stock has expired cannot cancel out what another hub holds.
 */
export const sellableUnits = ({ onHand, reserved, expired }: StockLevels): number =>
  Math.max(0, onHand - expired - reserved);

/** Expired units still on the shelf, keyed by `stockKey`. A line with none is absent. */
export async function readExpiredUnits(
  client: Prisma.TransactionClient,
  warehouseIds: readonly string[],
  variantIds: readonly string[],
  now: Date,
): Promise<Map<string, number>> {
  const batches = await client.inventoryBatch.groupBy({
    by: ['warehouseId', 'variantId'],
    where: {
      warehouseId: { in: [...warehouseIds] },
      variantId: { in: [...variantIds] },
      quantity: { gt: 0 },
      expiresAt: { lte: now },
    },
    _sum: { quantity: true },
  });

  return new Map(
    batches.map((batch) => [
      stockKey(batch.warehouseId, batch.variantId),
      batch._sum.quantity ?? 0,
    ]),
  );
}

/** What every active hub can sell of these variants. A hub that never stocked one is absent. */
export async function readSellableStock(
  client: Prisma.TransactionClient,
  variantIds: readonly string[],
  now: Date,
): Promise<SellableStock[]> {
  if (variantIds.length === 0) {
    return [];
  }

  const lines = await client.inventory.findMany({
    where: { variantId: { in: [...variantIds] }, warehouse: { isActive: true } },
    select: { warehouseId: true, variantId: true, quantityOnHand: true, quantityReserved: true },
  });
  const warehouseIds = [...new Set(lines.map((line) => line.warehouseId))];
  const expired = await readExpiredUnits(client, warehouseIds, variantIds, now);

  return lines.map((line) => ({
    warehouseId: line.warehouseId,
    variantId: line.variantId,
    units: sellableUnits({
      onHand: line.quantityOnHand,
      reserved: line.quantityReserved,
      expired: expired.get(stockKey(line.warehouseId, line.variantId)) ?? 0,
    }),
  }));
}

/**
 * One hub's levels for these variants, keyed by variant, with the stock rows locked until the
 * transaction ends, so nobody else can promise or take the same units meanwhile.
 *
 * Expired units are read by a second statement on purpose. A statement that waited for the lock
 * re-reads the locked row but still sees every other table as it was before the wait.
 */
export async function lockStockLevels(
  tx: Prisma.TransactionClient,
  warehouseId: string,
  variantIds: readonly string[],
  now: Date,
): Promise<Map<string, StockLevels>> {
  const ids = Prisma.join(variantIds.map((id) => Prisma.sql`${id}::uuid`));
  // Always locked in the same order, so two orders sharing items cannot deadlock.
  const lines = await tx.$queryRaw<{ variantId: string; onHand: number; reserved: number }[]>`
    SELECT variant_id::text AS "variantId", quantity_on_hand AS "onHand",
      quantity_reserved AS reserved
    FROM inventory
    WHERE warehouse_id = ${warehouseId}::uuid AND variant_id IN (${ids})
    ORDER BY id
    FOR UPDATE`;
  const expired = await readExpiredUnits(tx, [warehouseId], variantIds, now);

  return new Map(
    lines.map(({ variantId, onHand, reserved }) => [
      variantId,
      { onHand, reserved, expired: expired.get(stockKey(warehouseId, variantId)) ?? 0 },
    ]),
  );
}
