import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditLogRepository, AuditLogWriteData } from '../admin/audit-log.repository';
import { StockLineDto } from './dto/inventory.dto';
import { WriteOffReason } from './dto/stock-correction.dto';
import { lockStockLevels } from './sellable-stock';
import { readStockLine } from './stock-lines';
import { refuseRemoval, RemovalRefusal } from './stock-removal';

/** Builds the audit row of a change from the value read under the lock. */
export type ChangeAuditBuilder<Value, Target> = (
  before: Value,
  target: Target,
) => AuditLogWriteData;

export interface WriteOffData {
  readonly batchId: string;
  readonly reason: WriteOffReason;
  /** Null: whatever is left in the batch when the lock is held. */
  readonly quantity: number | null;
  readonly note: string | null;
  readonly actorId: string;
}

/** `undefined` = no such batch; `null` = the database failed. Nothing is written on a refusal. */
export type WriteOffResult =
  | { readonly kind: 'written-off'; readonly line: StockLineDto }
  | { readonly kind: 'batch-short'; readonly left: number }
  | { readonly kind: 'refused'; readonly refusal: RemovalRefusal; readonly units: number }
  | null
  | undefined;

export interface BatchIdentity {
  readonly id: string;
  readonly variantId: string;
  readonly warehouseId: string;
}

/** The batch as the cost change left it. */
export interface BatchCost extends BatchIdentity {
  readonly unitCostPoysha: bigint | null;
}

/**
 * Corrections to one stock line or one batch. Each reads what it changes under a row lock, in the
 * transaction that changes it. `undefined` = no such row; `null` = the database failed.
 */
@Injectable()
export class StockCorrectionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogRepository,
    @InjectPinoLogger(StockCorrectionRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Takes units off one named batch, where an adjustment takes them off whichever expires first.
   *
   * The stock row is locked before the batch is read, the order dispatch and adjustments use, so
   * they cannot deadlock and what is read is what is left.
   */
  async writeOffBatch(data: WriteOffData): Promise<WriteOffResult> {
    try {
      return await this.prisma.$transaction(async (tx): Promise<WriteOffResult> => {
        const where = { id: data.batchId };
        const batch = await tx.inventoryBatch.findUnique({
          where,
          select: { warehouseId: true, variantId: true },
        });

        if (!batch) {
          return undefined;
        }

        const { warehouseId, variantId } = batch;
        const levels = await lockStockLevels(tx, warehouseId, [variantId], new Date());
        const { quantity: left } = await tx.inventoryBatch.findUniqueOrThrow({
          where,
          select: { quantity: true },
        });
        const units = data.quantity ?? left;

        if (left === 0 || units > left) {
          return { kind: 'batch-short', left };
        }

        const refusal = refuseRemoval(levels.get(variantId), units);
        if (refusal) {
          return { kind: 'refused', refusal, units };
        }

        await StockCorrectionRepository.takeOff(tx, { ...data, warehouseId, variantId, units });

        return { kind: 'written-off', line: await readStockLine(tx, warehouseId, variantId) };
      });
    } catch (error) {
      this.logger.error(
        { err: error, batchId: data.batchId },
        'Exception occurred in StockCorrectionRepository.writeOffBatch',
      );
      return null;
    }
  }

  /** The batch, the total and the ledger entry, together. */
  private static async takeOff(
    tx: Prisma.TransactionClient,
    data: WriteOffData & { warehouseId: string; variantId: string; units: number },
  ): Promise<void> {
    const { batchId, warehouseId, variantId, units, reason, note, actorId } = data;

    await tx.inventoryBatch.update({
      where: { id: batchId },
      data: { quantity: { decrement: units } },
    });
    await tx.inventory.update({
      where: { warehouseId_variantId: { warehouseId, variantId } },
      data: { quantityOnHand: { decrement: units } },
    });
    await tx.stockMovement.create({
      data: {
        warehouse: { connect: { id: warehouseId } },
        variant: { connect: { id: variantId } },
        batch: { connect: { id: batchId } },
        delta: -units,
        reason,
        note,
        actorId,
      },
    });
  }

  /** Setting the level a line already has writes nothing, the audit row included. */
  async setReorderLevel(
    warehouseId: string,
    variantId: string,
    reorderLevel: number | null,
    audit: ChangeAuditBuilder<number | null, { warehouseId: string; variantId: string }>,
  ): Promise<StockLineDto | null | undefined> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const [line] = await tx.$queryRaw<{ id: string; reorderLevel: number | null }[]>`
          SELECT id::text AS id, reorder_level AS "reorderLevel" FROM inventory
          WHERE warehouse_id = ${warehouseId}::uuid AND variant_id = ${variantId}::uuid
          FOR UPDATE`;

        if (!line) {
          return undefined;
        }

        if (line.reorderLevel !== reorderLevel) {
          await tx.inventory.update({ where: { id: line.id }, data: { reorderLevel } });
          await this.auditLog.appendWithin(
            tx,
            audit(line.reorderLevel, { warehouseId, variantId }),
          );
        }

        return await readStockLine(tx, warehouseId, variantId);
      });
    } catch (error) {
      this.logger.error(
        { err: error, warehouseId, variantId },
        'Exception occurred in StockCorrectionRepository.setReorderLevel',
      );
      return null;
    }
  }

  /** Works on a used-up batch too: the profit on what it sold still depends on its cost. */
  async setBatchCost(
    batchId: string,
    unitCostPoysha: bigint | null,
    audit: ChangeAuditBuilder<bigint | null, BatchIdentity>,
  ): Promise<BatchCost | null | undefined> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const [before] = await tx.$queryRaw<BatchCost[]>`
          SELECT id::text AS id, variant_id::text AS "variantId",
            warehouse_id::text AS "warehouseId", unit_cost_poysha AS "unitCostPoysha"
          FROM inventory_batches
          WHERE id = ${batchId}::uuid
          FOR UPDATE`;

        if (!before) {
          return undefined;
        }

        if (before.unitCostPoysha !== unitCostPoysha) {
          await tx.inventoryBatch.update({ where: { id: batchId }, data: { unitCostPoysha } });
          await this.auditLog.appendWithin(tx, audit(before.unitCostPoysha, before));
        }

        return { ...before, unitCostPoysha };
      });
    } catch (error) {
      this.logger.error(
        { err: error, batchId },
        'Exception occurred in StockCorrectionRepository.setBatchCost',
      );
      return null;
    }
  }
}
