import { Prisma, User } from '../../infra/prisma/prisma-client';
import { Money } from '../../common/money/money';
import { OrderConstants } from '../order/order.constants';
import { AdminAuditEntities } from './admin.constants';
import { AdminUserDetailDto, AdminUserDto, CustomerOrderDto } from './dto/admin-user.dto';
import { AuditLogEntryDto } from './dto/audit-log.dto';
import { CustomerOrderRow } from './admin-user.repository';
import { AuditLogRow } from './audit-log.repository';
import { RecordNames, RecordRef } from './record-names.repository';

/** An id kept in a row's snapshots, whichever of them has it. */
const snapshotId = ({ before, after }: AuditLogRow, key: string): string | null => {
  const holder = [after, before].find(
    (side): side is Prisma.JsonObject =>
      typeof side === 'object' && side !== null && !Array.isArray(side) && key in side,
  );
  const id = holder?.[key];
  return typeof id === 'string' ? id : null;
};

/**
 * Audit rows to the wire contract.
 *
 * Written out longhand rather than spread, so a column added to the table is never published
 * to the admin portal by accident.
 */
export const AdminMapper = {
  toAuditEntry(entry: AuditLogRow, names: RecordNames): AuditLogEntryDto {
    const { targetType, targetId } = AdminMapper.auditTargetOf(entry);
    const target = targetId === null ? undefined : names.get(targetId);
    return {
      id: entry.id,
      actorId: entry.actorId,
      actorName: entry.actor.fullName ?? entry.actor.email,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      targetType: target?.type ?? targetType,
      targetId: target?.id ?? targetId,
      targetLabel: target?.label ?? null,
      before: entry.before,
      after: entry.after,
      requestId: entry.requestId,
      createdAt: entry.createdAt,
    };
  },

  toAuditEntries(entries: readonly AuditLogRow[], names: RecordNames): AuditLogEntryDto[] {
    return entries.map((entry) => AdminMapper.toAuditEntry(entry, names));
  },

  /**
   * What staff can open and recognise for a row: a payment's order and an image's product. The
   * activity feed makes the same choice in SQL (`ActivityRepository.auditPart`).
   */
  auditTargetOf(entry: AuditLogRow): RecordRef {
    switch (entry.entityType) {
      case AdminAuditEntities.PaymentTransaction:
        return {
          targetType: OrderConstants.OrderResourceName,
          targetId: snapshotId(entry, 'orderId'),
        };
      case AdminAuditEntities.ProductImage:
        return {
          targetType: AdminAuditEntities.Product,
          targetId: snapshotId(entry, 'productId'),
        };
      default:
        return { targetType: entry.entityType, targetId: entry.entityId };
    }
  },

  /**
   * A user as staff see them. Wider than `UserProfileDto` — it carries `isActive` and
   * `lastSeenAt`, which a customer never sees about themselves — but still written out
   * longhand so a new column is never published by accident.
   */
  toAdminUser(user: User): AdminUserDto {
    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      lastSeenAt: user.lastSeenAt,
      createdAt: user.createdAt,
    };
  },

  toAdminUsers(users: readonly User[]): AdminUserDto[] {
    return users.map((user) => AdminMapper.toAdminUser(user));
  },

  /**
   * The two sign-in facts go out as yes or no; the secret and the times stay here. `lastSeenAt`
   * comes from the sessions: nothing writes the column of that name on the account.
   */
  toAdminUserDetail(user: User, lastSeenAt: Date | null): AdminUserDetailDto {
    return {
      ...AdminMapper.toAdminUser(user),
      lastSeenAt,
      emailVerified: user.emailVerifiedAt !== null,
      twoStepOn: user.totpEnabledAt !== null,
    };
  },

  toCustomerOrders(orders: readonly CustomerOrderRow[]): CustomerOrderDto[] {
    return orders.map((order) => ({
      orderNumber: order.orderNumber,
      status: order.status,
      totalPoysha: Money.toJsonNumber(order.totalPoysha),
      placedAt: order.placedAt,
    }));
  },
} as const;
