import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ServiceResponse } from '../../common/types/service-response';
import {
  DeliverySlot,
  DeliveryZone,
  DeliveryZoneRule,
  OrderStatus,
  Prisma,
} from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditLogRepository, AuditLogWriteData } from '../admin/audit-log.repository';
import { DeliveryConstants } from './delivery.constants';
import { occurrenceKey } from './slot-availability';
import { OPEN_ORDER } from './slot-rules';
import { RuleSpec } from './zone-rules';

export type ZoneWithRules = Prisma.DeliveryZoneGetPayload<{ include: { rules: true } }>;

/** Builds the audit row for one record. `before` is null when it was just made. */
export type AuditBuilder<TRecord> = (before: TRecord | null, after: TRecord) => AuditLogWriteData;

/** Asked while the record is locked, so what it was told still holds when the write lands. */
export type RefuseChange<TRecord> = (current: TRecord) => ServiceResponse<never> | null;

/** `null` = the database failed. Every kind but `saved` means nothing was written. */
export type ZoneSaveResult =
  | { readonly kind: 'saved'; readonly zone: ZoneWithRules }
  | { readonly kind: 'refused'; readonly refusal: ServiceResponse<never> }
  | { readonly kind: 'place-taken' }
  | { readonly kind: 'no-zone' }
  | null;

/** A window with the number of orders still to be delivered in it. */
export type SlotWithOrders = DeliverySlot & { readonly openOrders: number };

/** `null` = the database failed. Every kind but `saved` means nothing was written. */
export type SlotSaveResult =
  | { readonly kind: 'saved'; readonly slot: SlotWithOrders }
  | { readonly kind: 'refused'; readonly refusal: ServiceResponse<never> }
  | { readonly kind: 'no-slot' }
  | { readonly kind: 'no-hub' }
  | null;

export interface ZoneWriteData {
  nameEn: string;
  nameBn: string | null;
  feePoysha: bigint;
  freeAbovePoysha: bigint | null;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
}

/** What an edit changes. A field left undefined stays as it is; `rules: null` keeps the places. */
export interface ZoneChange {
  data: Partial<ZoneWriteData>;
  rules: RuleSpec[] | null;
}

export interface SlotWriteData {
  warehouseId: string;
  labelEn: string;
  labelBn: string | null;
  startMinute: number;
  endMinute: number;
  daysOfWeek: number[];
  capacity: number;
  cutoffMinutes: number;
  supportsPerishable: boolean;
  isActive: boolean;
  sortOrder: number;
}

@Injectable()
export class DeliveryRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogRepository,
    @InjectPinoLogger(DeliveryRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Every rule that could apply to one address, plus the default zone.
   *
   * Deliberately one query rather than three increasingly specific ones: the candidate set is
   * tiny, and picking the winner in memory keeps the precedence rule in a single readable
   * place instead of spread across three round trips.
   */
  async findCandidates(
    division: string,
    district: string,
    unit: string,
  ): Promise<{
    rules: (DeliveryZoneRule & { zone: DeliveryZone })[];
    fallback: DeliveryZone | null;
  } | null> {
    try {
      const [rules, fallback] = await this.prisma.$transaction([
        this.prisma.deliveryZoneRule.findMany({
          where: {
            zone: { isActive: true },
            division,
            OR: [
              { district: null, unit: null },
              { district, unit: null },
              { district, unit },
            ],
          },
          include: { zone: true },
        }),
        this.prisma.deliveryZone.findFirst({ where: { isDefault: true, isActive: true } }),
      ]);

      return { rules, fallback };
    } catch (error) {
      this.logger.error(
        { err: error, division, district, unit },
        'Exception occurred in DeliveryRepository.findCandidates',
      );
      return null;
    }
  }

  /** The zones that set fees today, in the admin's order; null when they cannot be read. */
  async findActiveZones(): Promise<DeliveryZone[] | null> {
    try {
      return await this.prisma.deliveryZone.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in DeliveryRepository.findActiveZones');
      return null;
    }
  }

  /** Creates a zone with its rules and its audit row, all or nothing. */
  async createZone(
    data: ZoneWriteData,
    rules: RuleSpec[],
    audit: AuditBuilder<ZoneWithRules>,
  ): Promise<ZoneSaveResult> {
    try {
      return await this.prisma.$transaction(async (tx): Promise<ZoneSaveResult> => {
        await DeliveryRepository.lockZones(tx);
        if (await DeliveryRepository.isPlaceTaken(tx, rules, null)) {
          return { kind: 'place-taken' };
        }
        if (data.isDefault) {
          await this.releaseDefault(tx, audit);
        }

        const zone = await tx.deliveryZone.create({
          data: { ...data, rules: { create: rules } },
          include: { rules: true },
        });
        await this.auditLog.appendWithin(tx, audit(null, zone));
        return { kind: 'saved', zone };
      });
    } catch (error) {
      this.logger.error(
        { err: error, nameEn: data.nameEn },
        'Exception occurred in DeliveryRepository.createZone',
      );
      return null;
    }
  }

  /**
   * Changes a zone, with its audit row, in one transaction.
   *
   * Rules are replaced rather than diffed: a partial rule update is how a place ends up in two
   * zones or none, and the set is small enough that rewriting it is cheaper than reasoning
   * about which half applied.
   */
  async updateZone(
    id: string,
    change: ZoneChange,
    refuse: RefuseChange<ZoneWithRules>,
    audit: AuditBuilder<ZoneWithRules>,
  ): Promise<ZoneSaveResult> {
    try {
      return await this.prisma.$transaction(async (tx): Promise<ZoneSaveResult> => {
        await DeliveryRepository.lockZones(tx);
        const current = await tx.deliveryZone.findUnique({
          where: { id },
          include: { rules: true },
        });
        if (!current) {
          return { kind: 'no-zone' };
        }
        const refusal = refuse(current);
        if (refusal) {
          return { kind: 'refused', refusal };
        }
        if (await DeliveryRepository.isPlaceTaken(tx, change.rules ?? [], id)) {
          return { kind: 'place-taken' };
        }

        const zone = await this.writeZone(tx, current, change, audit);
        return { kind: 'saved', zone };
      });
    } catch (error) {
      this.logger.error(
        { err: error, zoneId: id },
        'Exception occurred in DeliveryRepository.updateZone',
      );
      return null;
    }
  }

  private async writeZone(
    tx: Prisma.TransactionClient,
    current: ZoneWithRules,
    { data, rules }: ZoneChange,
    audit: AuditBuilder<ZoneWithRules>,
  ): Promise<ZoneWithRules> {
    if (data.isDefault && !current.isDefault) {
      await this.releaseDefault(tx, audit);
    }
    if (rules) {
      await tx.deliveryZoneRule.deleteMany({ where: { zoneId: current.id } });
    }

    const updated = await tx.deliveryZone.update({
      where: { id: current.id },
      data: { ...data, ...(rules ? { rules: { create: rules } } : {}) },
      include: { rules: true },
    });
    await this.auditLog.appendWithin(tx, audit(current, updated));
    return updated;
  }

  /**
   * Unmarks the current default, with its own audit row, so another zone can be marked in the same
   * transaction. It comes first because the unique index is checked row by row. A checkout reading
   * meanwhile sees the old default until the commit and the new one after, never neither.
   */
  private async releaseDefault(
    tx: Prisma.TransactionClient,
    audit: AuditBuilder<ZoneWithRules>,
  ): Promise<void> {
    const previous = await tx.deliveryZone.findFirst({
      where: { isDefault: true },
      include: { rules: true },
    });
    if (!previous) {
      return;
    }

    const released = await tx.deliveryZone.update({
      where: { id: previous.id },
      data: { isDefault: false },
      include: { rules: true },
    });
    await this.auditLog.appendWithin(tx, audit(previous, released));
  }

  /**
   * Makes zone changes take turns: two people moving the default at once, or claiming one place,
   * would each find it free. `$executeRaw` because the function returns `void`, which `$queryRaw`
   * cannot map.
   */
  private static async lockZones(tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${DeliveryConstants.ZoneLockKey}::bigint)`;
  }

  /** Whether a zone other than this one claims any of these places. */
  private static async isPlaceTaken(
    tx: Prisma.TransactionClient,
    rules: RuleSpec[],
    zoneId: string | null,
  ): Promise<boolean> {
    if (rules.length === 0) {
      return false;
    }

    const taken = await tx.deliveryZoneRule.findFirst({
      where: {
        OR: rules.map((rule) => ({ ...rule })),
        ...(zoneId ? { zoneId: { not: zoneId } } : {}),
      },
      select: { id: true },
    });
    return taken !== null;
  }

  async findAll(activeOnly: boolean): Promise<ZoneWithRules[] | null> {
    try {
      return await this.prisma.deliveryZone.findMany({
        where: activeOnly ? { isActive: true } : {},
        include: { rules: true },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in DeliveryRepository.findAll');
      return null;
    }
  }

  /** Active windows offered by one hub. */
  async findSlotsForWarehouse(warehouseId: string): Promise<DeliverySlot[] | null> {
    try {
      return await this.prisma.deliverySlot.findMany({
        where: { warehouseId, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { startMinute: 'asc' }],
      });
    } catch (error) {
      this.logger.error(
        { err: error, warehouseId },
        'Exception occurred in DeliveryRepository.findSlotsForWarehouse',
      );
      return null;
    }
  }

  /**
   * How many orders each window already holds, over a date range.
   *
   * Cancelled and refunded orders release their place: a van that is not delivering an order
   * has room for another. Counting them would make a busy day of cancellations look full.
   */
  async countBookings(
    slotIds: string[],
    from: Date,
    to: Date,
  ): Promise<Map<string, number> | null> {
    if (slotIds.length === 0) {
      return new Map();
    }

    try {
      const rows = await this.prisma.order.groupBy({
        by: ['deliverySlotId', 'deliveryDate'],
        where: {
          deliverySlotId: { in: slotIds },
          deliveryDate: { gte: from, lte: to },
          status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REFUNDED] },
        },
        _count: { _all: true },
      });

      const counts = new Map<string, number>();

      for (const row of rows) {
        if (row.deliverySlotId && row.deliveryDate) {
          counts.set(occurrenceKey(row.deliverySlotId, row.deliveryDate), row._count._all);
        }
      }

      return counts;
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in DeliveryRepository.countBookings');
      return null;
    }
  }

  async findSlotById(id: string): Promise<DeliverySlot | null | undefined> {
    try {
      return (await this.prisma.deliverySlot.findUnique({ where: { id } })) ?? undefined;
    } catch (error) {
      this.logger.error(
        { err: error, slotId: id },
        'Exception occurred in DeliveryRepository.findSlotById',
      );
      return null;
    }
  }

  /** Every window with its open orders, for the admin list. */
  async findAllSlots(): Promise<SlotWithOrders[] | null> {
    try {
      const slots = await this.prisma.deliverySlot.findMany({
        orderBy: [{ warehouseId: 'asc' }, { sortOrder: 'asc' }, { startMinute: 'asc' }],
        include: { _count: { select: { orders: { where: OPEN_ORDER } } } },
      });

      return slots.map(({ _count: count, ...slot }) => ({ ...slot, openOrders: count.orders }));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in DeliveryRepository.findAllSlots');
      return null;
    }
  }

  async createSlot(
    data: SlotWriteData,
    audit: AuditBuilder<DeliverySlot>,
  ): Promise<SlotSaveResult> {
    try {
      return await this.prisma.$transaction(async (tx): Promise<SlotSaveResult> => {
        if (!(await DeliveryRepository.hubExists(tx, data.warehouseId))) {
          return { kind: 'no-hub' };
        }

        const created = await tx.deliverySlot.create({ data });
        await this.auditLog.appendWithin(tx, audit(null, created));
        return { kind: 'saved', slot: { ...created, openOrders: 0 } };
      });
    } catch (error) {
      this.logger.error(
        { err: error, warehouseId: data.warehouseId },
        'Exception occurred in DeliveryRepository.createSlot',
      );
      return null;
    }
  }

  /**
   * Changes a window, with its audit row, in one transaction.
   *
   * The row is locked before its orders are counted. An order being written holds a key lock on its
   * slot until it commits, so it is either counted here or waits for this change.
   */
  async updateSlot(
    id: string,
    data: Partial<SlotWriteData>,
    refuse: RefuseChange<SlotWithOrders>,
    audit: AuditBuilder<DeliverySlot>,
  ): Promise<SlotSaveResult> {
    try {
      return await this.prisma.$transaction(async (tx): Promise<SlotSaveResult> => {
        await tx.$queryRaw`SELECT id FROM delivery_slots WHERE id = ${id}::uuid FOR UPDATE`;
        const current = await tx.deliverySlot.findUnique({ where: { id } });
        if (!current) {
          return { kind: 'no-slot' };
        }
        const openOrders = await tx.order.count({ where: { deliverySlotId: id, ...OPEN_ORDER } });
        const refusal = refuse({ ...current, openOrders });
        if (refusal) {
          return { kind: 'refused', refusal };
        }
        if (data.warehouseId && !(await DeliveryRepository.hubExists(tx, data.warehouseId))) {
          return { kind: 'no-hub' };
        }

        const updated = await tx.deliverySlot.update({ where: { id }, data });
        await this.auditLog.appendWithin(tx, audit(current, updated));
        return { kind: 'saved', slot: { ...updated, openOrders } };
      });
    } catch (error) {
      this.logger.error(
        { err: error, slotId: id },
        'Exception occurred in DeliveryRepository.updateSlot',
      );
      return null;
    }
  }

  private static async hubExists(tx: Prisma.TransactionClient, id: string): Promise<boolean> {
    return (await tx.warehouse.findUnique({ where: { id }, select: { id: true } })) !== null;
  }
}
