import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { UserRole } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { InventoryConstants } from '../inventory/inventory.constants';
import { OrderConstants } from '../order/order.constants';
import { AdminAuditEntities } from './admin.constants';

/** What an account that shops leads to. Staff have another page, and an account can change sides. */
const CUSTOMER_TARGET = 'Customer';

/** What a line of the audit log or the activity feed points at. */
export interface RecordRef {
  readonly targetType: string;
  readonly targetId: string | null;
}

/** A record as a person would name it. */
export interface RecordName {
  readonly type: string;
  readonly id: string;
  readonly label: string;
}

/** Names keyed by the `targetId` of the refs that point at them. */
export type RecordNames = ReadonlyMap<string, RecordName>;

interface Named {
  readonly id: string;
  readonly label: string;
  /** Where the row leads instead of to itself. */
  readonly leadsTo?: { readonly type: string; readonly id: string };
}

/**
 * The names of records the audit log and the dashboard's activity feed point at, as they are now.
 * One place, so both name a thing alike. Read-only; `null` when a read failed.
 */
@Injectable()
export class RecordNamesRepository {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(RecordNamesRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** Names what the refs point at. A record that is gone is left out. */
  async findNames(refs: readonly RecordRef[]): Promise<RecordNames | null> {
    try {
      const idsByType = new Map<string, Set<string>>();
      for (const { targetType, targetId } of refs) {
        if (targetId !== null) {
          idsByType.set(targetType, (idsByType.get(targetType) ?? new Set()).add(targetId));
        }
      }
      const found = await Promise.all(
        [...idsByType].map(async ([type, ids]) =>
          (await this.nameAll(type, [...ids])).map(
            ({ id, label, leadsTo }): [string, RecordName] => [
              id,
              { label, ...(leadsTo ?? { type, id }) },
            ],
          ),
        ),
      );

      return new Map(found.flat());
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in RecordNamesRepository.findNames');
      return null;
    }
  }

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

  /** By the role an account has now, whatever it was when the row was written. */
  private async nameAccounts(ids: string[]): Promise<Named[]> {
    const accounts = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true, email: true, role: true },
    });

    return accounts.map(({ id, fullName, email, role }) => ({
      id,
      label: fullName ?? email,
      ...(role === UserRole.CUSTOMER ? { leadsTo: { type: CUSTOMER_TARGET, id } } : {}),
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
        return await this.nameAccounts(ids);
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
