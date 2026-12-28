import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma, UserRole } from '../../../infra/prisma/prisma-client';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { AdminAuditEntities } from '../../admin/admin.constants';
import { InventoryConstants } from '../../inventory/inventory.constants';
import { OrderConstants } from '../../order/order.constants';
import { ActivityPosition } from './activity-cursor';
import { ActivityKind, ActivityKindByAction, ActivitySource } from './team.constants';

export interface ActivityFilter {
  readonly after: ActivityPosition | null;
  readonly actorId: string | null;
  readonly kind: ActivityKind | null;
}

export interface ActivityRow extends ActivityPosition {
  readonly actorId: string;
  readonly actorName: string | null;
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string | null;
  readonly quantity: number | null;
}

/** What a row was done to, as a person would name it. */
export interface ActivityTarget {
  readonly type: string;
  readonly id: string;
  readonly label: string;
}

/** Targets keyed by the `targetId` of the rows that point at them. */
export type ActivityTargets = ReadonlyMap<string, ActivityTarget>;

interface Named {
  readonly id: string;
  readonly label: string;
  /** Where the row leads instead of to itself. */
  readonly leadsTo?: { readonly type: string; readonly id: string };
}

/** What staff did, from the three tables that record it. Read-only; `null` when a read failed. */
@Injectable()
export class ActivityRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(ActivityRepository.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The newest rows of the feed. Each table gives up its own newest `take` by its index on time,
   * and only those are merged, so the cost does not grow with the history.
   */
  async findPage(filter: ActivityFilter, take: number): Promise<ActivityRow[] | null> {
    try {
      const parts = ActivityRepository.partsFor(filter).map(
        (part) => Prisma.sql`(${part} ORDER BY e.created_at DESC, e.id DESC LIMIT ${take})`,
      );

      return await this.prisma.$queryRaw<ActivityRow[]>(Prisma.sql`
        SELECT f.id::text AS id, f.source, f.at, f.actor_id::text AS "actorId",
          COALESCE(u.full_name, u.email) AS "actorName", f.action,
          f.target_type AS "targetType", f.target_id AS "targetId", f.quantity
        FROM (${Prisma.join(parts, ' UNION ALL ')}) f
        LEFT JOIN users u ON u.id = f.actor_id
        ORDER BY f.at DESC, f.source DESC, f.id DESC
        LIMIT ${take}`);
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in ActivityRepository.findPage');
      return null;
    }
  }

  /** Names what the rows point at. A target that is gone is left out. */
  async findTargets(rows: readonly ActivityRow[]): Promise<ActivityTargets | null> {
    try {
      const idsByType = new Map<string, Set<string>>();
      for (const { targetType, targetId } of rows) {
        if (targetId !== null) {
          idsByType.set(targetType, (idsByType.get(targetType) ?? new Set()).add(targetId));
        }
      }
      const found = await Promise.all(
        [...idsByType].map(async ([type, ids]) =>
          (await this.nameAll(type, [...ids])).map(
            ({ id, label, leadsTo }): [string, ActivityTarget] => [
              id,
              { label, ...(leadsTo ?? { type, id }) },
            ],
          ),
        ),
      );

      return new Map(found.flat());
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in ActivityRepository.findTargets');
      return null;
    }
  }

  // ── The tables ────────────────────────────────────────────────────────────

  private static partsFor({ kind, ...filter }: ActivityFilter): Prisma.Sql[] {
    const audit = (): Prisma.Sql => ActivityRepository.auditPart(filter, kind);
    switch (kind) {
      case null:
        return [
          audit(),
          ActivityRepository.orderPart(filter),
          ActivityRepository.stockPart(filter),
        ];
      case 'orders':
        return [ActivityRepository.orderPart(filter)];
      case 'stock':
        return [audit(), ActivityRepository.stockPart(filter)];
      default:
        return [audit()];
    }
  }

  /**
   * A payment points at its order and an image at its product: that is what staff can open and
   * recognise, and a removed image is no longer there to ask.
   */
  private static auditPart(
    filter: Omit<ActivityFilter, 'kind'>,
    kind: ActivityKind | null,
  ): Prisma.Sql {
    const actions = Object.entries(ActivityKindByAction)
      .filter(([, its]) => its === kind)
      .map(([action]) => action);
    const ofKind =
      kind === null ? Prisma.empty : Prisma.sql`AND e.action IN (${Prisma.join(actions)})`;
    const { PaymentTransaction, ProductImage, Product } = AdminAuditEntities;

    return Prisma.sql`
      SELECT e.id, 'audit' AS source, e.created_at AS at, e.actor_id, e.action,
        CASE e.entity_type
          WHEN ${PaymentTransaction} THEN ${OrderConstants.OrderResourceName}
          WHEN ${ProductImage} THEN ${Product}
          ELSE e.entity_type END AS target_type,
        CASE e.entity_type
          WHEN ${PaymentTransaction} THEN COALESCE(e.after->>'orderId', e.before->>'orderId')
          WHEN ${ProductImage} THEN COALESCE(e.after->>'productId', e.before->>'productId')
          ELSE e.entity_id END AS target_id,
        NULL::int AS quantity
      FROM admin_audit_log e
      WHERE ${ActivityRepository.reached('audit', filter)} ${ofKind}`;
  }

  /** A customer who cancels their own order is on the event too, and is not staff. */
  private static orderPart(filter: Omit<ActivityFilter, 'kind'>): Prisma.Sql {
    return Prisma.sql`
      SELECT e.id, 'order' AS source, e.created_at AS at, e.actor_id,
        'order.' || lower(e.to_status::text) AS action,
        ${OrderConstants.OrderResourceName} AS target_type, e.order_id::text AS target_id,
        NULL::int AS quantity
      FROM order_events e
      JOIN orders o ON o.id = e.order_id
      LEFT JOIN users a ON a.id = e.actor_id
      WHERE ${ActivityRepository.reached('order', filter)} AND e.actor_id IS NOT NULL
        AND (e.actor_id <> o.user_id OR a.role::text <> ${UserRole.CUSTOMER})`;
  }

  private static stockPart(filter: Omit<ActivityFilter, 'kind'>): Prisma.Sql {
    return Prisma.sql`
      SELECT e.id, 'stock' AS source, e.created_at AS at, e.actor_id,
        'stock.' || lower(e.reason::text) AS action,
        ${AdminAuditEntities.ProductVariant} AS target_type, e.variant_id::text AS target_id,
        e.delta AS quantity
      FROM stock_movements e
      WHERE ${ActivityRepository.reached('stock', filter)} AND e.actor_id IS NOT NULL`;
  }

  /**
   * The rows of one table that come after the cursor, by one person if asked. The first comparison
   * repeats part of the second because it is the one an index on time can use.
   */
  private static reached(
    source: ActivitySource,
    { after, actorId }: Omit<ActivityFilter, 'kind'>,
  ): Prisma.Sql {
    const by = actorId === null ? Prisma.sql`TRUE` : Prisma.sql`e.actor_id = ${actorId}::uuid`;
    return after === null
      ? by
      : Prisma.sql`${by} AND e.created_at <= ${after.at}
          AND (e.created_at, ${source}::text, e.id)
            < (${after.at}, ${after.source}::text, ${after.id}::uuid)`;
  }

  // ── Their names ───────────────────────────────────────────────────────────

  private async nameAll(type: string, ids: string[]): Promise<Named[]> {
    const where = { id: { in: ids } };
    const named = { where, select: { id: true, nameEn: true } } as const;
    const byName = (rows: { id: string; nameEn: string }[]): Named[] =>
      rows.map(({ id, nameEn }) => ({ id, label: nameEn }));

    switch (type) {
      case OrderConstants.OrderResourceName:
        return (
          await this.prisma.order.findMany({ where, select: { id: true, orderNumber: true } })
        ).map(({ id, orderNumber }) => ({ id, label: orderNumber }));
      case AdminAuditEntities.Product:
        return byName(await this.prisma.product.findMany(named));
      case AdminAuditEntities.Category:
        return byName(await this.prisma.category.findMany(named));
      case AdminAuditEntities.DeliveryZone:
        return byName(await this.prisma.deliveryZone.findMany(named));
      case InventoryConstants.WarehouseResourceName:
        return byName(await this.prisma.warehouse.findMany(named));
      case AdminAuditEntities.ProductVariant:
        return await this.nameVariants(ids);
      default:
        return await this.nameOther(type, ids);
    }
  }

  /** A pack has no page of its own, so its rows lead to the product. */
  private async nameVariants(ids: string[]): Promise<Named[]> {
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: ids } },
      select: { id: true, nameEn: true, product: { select: { id: true, nameEn: true } } },
    });

    return variants.map(({ id, nameEn, product }) => ({
      id,
      label: `${product.nameEn}, ${nameEn}`,
      leadsTo: { type: AdminAuditEntities.Product, id: product.id },
    }));
  }

  /** Anything not listed, a session or the settings among them, has no name of its own. */
  private async nameOther(type: string, ids: string[]): Promise<Named[]> {
    const where = { id: { in: ids } };

    switch (type) {
      case AdminAuditEntities.Promotion:
        return (
          await this.prisma.promotion.findMany({ where, select: { id: true, code: true } })
        ).map(({ id, code }) => ({ id, label: code }));
      case AdminAuditEntities.Review:
        return (
          await this.prisma.review.findMany({
            where,
            select: { id: true, product: { select: { nameEn: true } } },
          })
        ).map(({ id, product }) => ({ id, label: product.nameEn }));
      case AdminAuditEntities.User:
        return (
          await this.prisma.user.findMany({
            where,
            select: { id: true, fullName: true, email: true },
          })
        ).map(({ id, fullName, email }) => ({ id, label: fullName ?? email }));
      case AdminAuditEntities.StaffInvitation:
        return (
          await this.prisma.staffInvitation.findMany({ where, select: { id: true, email: true } })
        ).map(({ id, email }) => ({ id, label: email }));
      case AdminAuditEntities.DeliverySlot:
        return (
          await this.prisma.deliverySlot.findMany({ where, select: { id: true, labelEn: true } })
        ).map(({ id, labelEn }) => ({ id, label: labelEn }));
      default:
        return [];
    }
  }
}
