import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Language, Order, Prisma, User, UserRole } from '../../infra/prisma/prisma-client';
import { PrismaErrorCodes } from '../../common/constants/app.constants';
import { BangladeshPhone } from '../../common/phone/bangladesh-phone';
import { ServiceResponse } from '../../common/types/service-response';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuthTokens } from '../auth/auth.constants';
import { SessionCachePort } from '../auth/sessions/session-cache.port';
import { AccountGroup, AccountGroups, AdminConstants } from './admin.constants';
import { AuditLogRepository, AuditLogWriteData } from './audit-log.repository';
import { AdminUserQueryDto } from './dto/admin-user.dto';

/** What to do with an account, decided while its row is locked. */
export type AccountDecision =
  | { readonly kind: 'refuse'; readonly refusal: ServiceResponse<never> }
  /** It already is as asked: nothing is written and nobody is signed out. */
  | { readonly kind: 'keep' }
  | {
      readonly kind: 'write';
      readonly data: Prisma.UserUpdateInput;
      readonly clearRecoveryCodes?: boolean;
      readonly audit: (updated: User, sessionsEnded: number) => AuditLogWriteData;
    };

/** `otherSuperAdmins` counts the enabled super admins that are not the target. */
export type DecideAccountChange = (target: User, otherSuperAdmins: number) => AccountDecision;

/** `undefined` = no such user; `null` = the transaction failed and nothing was applied. */
export type AccountChangeResult =
  | { readonly kind: 'changed'; readonly user: User }
  | { readonly kind: 'unchanged'; readonly user: User }
  | { readonly kind: 'refused'; readonly refusal: ServiceResponse<never> }
  | null
  | undefined;

/** What staff supply to open a customer account. The role is not among them. */
export interface NewCustomerData {
  email: string;
  fullName: string;
  preferredLanguage: Language;
  passwordHash: string;
}

export type CreateCustomerResult = { kind: 'created'; user: User } | { kind: 'exists' } | null;

/** All that is read of a customer's order here: SUPPORT may see nothing more of it. */
const CUSTOMER_ORDER_COLUMNS = {
  orderNumber: true,
  status: true,
  totalPoysha: true,
  placedAt: true,
} as const satisfies Prisma.OrderSelect;

export type CustomerOrderRow = Pick<Order, keyof typeof CUSTOMER_ORDER_COLUMNS>;

const GROUP_ROLES: Readonly<Record<AccountGroup, Prisma.UserWhereInput>> = {
  [AccountGroups.Customer]: { role: UserRole.CUSTOMER },
  [AccountGroups.Staff]: { role: { not: UserRole.CUSTOMER } },
};

export interface AdminUserPage {
  items: User[];
  total: number;
}

/**
 * Staff-side view of the user table.
 *
 * Separate from `AuthRepository`, which owns provisioning and is scoped to one caller's own
 * row. Everything here reads or writes somebody else's account, which is exactly why every
 * mutation carries an audit row.
 */
@Injectable()
export class AdminUserRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogRepository,
    @Inject(AuthTokens.SessionCache) private readonly sessionCache: SessionCachePort,
    @InjectPinoLogger(AdminUserRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** `group` is the caller's to decide, not the query's: it is what SUPPORT is held to. */
  async findPage(
    query: AdminUserQueryDto,
    group: AccountGroup | undefined,
  ): Promise<AdminUserPage | null> {
    try {
      const where = AdminUserRepository.buildWhere(query, group);

      const [items, total] = await this.prisma.$transaction([
        this.prisma.user.findMany({
          where,
          // The id settles accounts made at the same moment, so none is on two pages or on none.
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: query.skip,
          take: query.limit,
        }),
        this.prisma.user.count({ where }),
      ]);

      return { items, total };
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminUserRepository.findPage');
      return null;
    }
  }

  /** One account. `undefined` = no such user, `null` = the read failed. */
  async findById(id: string): Promise<User | null | undefined> {
    try {
      return (await this.prisma.user.findUnique({ where: { id } })) ?? undefined;
    } catch (error) {
      this.logger.error(
        { err: error, userId: id },
        'Exception occurred in AdminUserRepository.findById',
      );
      return null;
    }
  }

  /**
   * When the account was last signed in and in use, from its sessions. `undefined` = it has none:
   * they are deleted once their ceiling passes, so this says "not lately", never "not ever".
   * `null` = the read failed.
   */
  async findLastSeen(userId: string): Promise<Date | null | undefined> {
    try {
      const { _max: latest } = await this.prisma.session.aggregate({
        where: { userId },
        _max: { lastUsedAt: true, createdAt: true },
      });
      // A session is only used after it is made, so the later of the two is the last of either.
      const times = [latest.lastUsedAt, latest.createdAt].filter((time) => time !== null);
      return times.length === 0
        ? undefined
        : new Date(Math.max(...times.map((time) => time.getTime())));
    } catch (error) {
      this.logger.error(
        { err: error, userId },
        'Exception occurred in AdminUserRepository.findLastSeen',
      );
      return null;
    }
  }

  /** The account's latest orders, newest first. `null` = the read failed. */
  async findRecentOrders(userId: string): Promise<CustomerOrderRow[] | null> {
    try {
      return await this.prisma.order.findMany({
        where: { userId },
        orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
        take: AdminConstants.RecentOrdersShown,
        select: CUSTOMER_ORDER_COLUMNS,
      });
    } catch (error) {
      this.logger.error(
        { err: error, userId },
        'Exception occurred in AdminUserRepository.findRecentOrders',
      );
      return null;
    }
  }

  /**
   * Changes an account, ends every session it has and writes the audit row, in ONE transaction.
   *
   * `decide` runs while the account's row is locked, so what it was told still holds when the
   * write lands. The enabled super admins are locked with it, always in id order: two of them
   * removing each other take turns, and the second is told that nobody else is left.
   *
   * The lock also closes the gap a sign-in could slip through. Inserting a session needs a lock on
   * its user's row, so it either commits first and is ended here, or waits and is then refused by
   * the re-read in `SessionService.issue`.
   *
   * Ending the sessions is not optional. One opened as a customer never passed a second factor, and
   * one that outlives a disabled account would work again as soon as the account is enabled.
   */
  async changeAccount(id: string, decide: DecideAccountChange): Promise<AccountChangeResult> {
    try {
      const result = await this.prisma.$transaction((tx) => this.changeWithin(tx, id, decide));

      if (result?.kind === 'changed') {
        await this.dropCachedSessions(id);
      }

      return result;
    } catch (error) {
      this.logger.error(
        { err: error, userId: id },
        'Exception occurred in AdminUserRepository.changeAccount',
      );
      return null;
    }
  }

  private async changeWithin(
    tx: Prisma.TransactionClient,
    id: string,
    decide: DecideAccountChange,
  ): Promise<Exclude<AccountChangeResult, null>> {
    await tx.$queryRaw`
      SELECT id FROM users
      WHERE id = ${id}::uuid OR (role = 'SUPER_ADMIN' AND is_active)
      ORDER BY id
      FOR UPDATE`;

    // Read after the lock, so these are the values the write will replace.
    const target = await tx.user.findUnique({ where: { id } });
    if (target === null) {
      return undefined;
    }
    const otherSuperAdmins = await tx.user.count({
      where: { role: UserRole.SUPER_ADMIN, isActive: true, id: { not: id } },
    });

    const decision = decide(target, otherSuperAdmins);
    if (decision.kind === 'refuse') {
      return { kind: 'refused', refusal: decision.refusal };
    }
    if (decision.kind === 'keep') {
      return { kind: 'unchanged', user: target };
    }

    const user = await tx.user.update({ where: { id }, data: decision.data });
    if (decision.clearRecoveryCodes) {
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: id } });
    }
    const ended = await tx.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.auditLog.appendWithin(tx, decision.audit(user, ended.count));
    return { kind: 'changed', user };
  }

  /**
   * Makes sessions cached before the change a miss. After the commit, not inside it: bumping
   * earlier leaves a window where a concurrent read fills the cache from the old row. A failure
   * here must not report a committed change as one that did not happen; the cache entry's own
   * lifetime is the backstop.
   */
  private async dropCachedSessions(userId: string): Promise<void> {
    try {
      await this.sessionCache.invalidateUser(userId);
    } catch (error) {
      this.logger.warn(
        { err: error, userId },
        'Session cache not cleared after an account change; the change stands',
      );
    }
  }

  /**
   * Creates a customer and writes its audit row in ONE transaction.
   *
   * The role is fixed to CUSTOMER here, after the spread, so no caller can mint staff through
   * this path. A unique-email rejection is an expected outcome and comes back as data; any other
   * fault is `null`. The password hash is never logged.
   */
  async createCustomerAudited(
    data: NewCustomerData,
    audit: (created: User) => AuditLogWriteData,
  ): Promise<CreateCustomerResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { ...data, role: UserRole.CUSTOMER, isActive: true, emailVerifiedAt: null },
        });
        await this.auditLog.appendWithin(tx, audit(created));
        return { kind: 'created', user: created } as const;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PrismaErrorCodes.UniqueConstraint
      ) {
        // `users.email` is the only unique column this transaction can hit.
        this.logger.info('Customer creation found an existing account; nothing created');
        return { kind: 'exists' };
      }

      this.logger.error(
        { err: error },
        'Exception occurred in AdminUserRepository.createCustomerAudited',
      );
      return null;
    }
  }

  private static buildWhere(
    query: AdminUserQueryDto,
    group: AccountGroup | undefined,
  ): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {};

    if (group) {
      // Beside `role`, not in place of it: a staff role asked for among customers finds nobody.
      where.AND = GROUP_ROLES[group];
    }

    if (query.role) {
      where.role = query.role;
    }

    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }

    const term = query.search?.trim();
    if (term) {
      where.OR = AdminUserRepository.searchFilter(term);
    }

    return where;
  }

  /** The email and the name, case ignored, and the phone when the text is one. */
  private static searchFilter(term: string): Prisma.UserWhereInput[] {
    const filters: Prisma.UserWhereInput[] = [
      { email: { contains: term, mode: 'insensitive' } },
      { fullName: { contains: term, mode: 'insensitive' } },
    ];
    const digits = BangladeshPhone.searchDigits(term);
    if (digits !== null) {
      filters.push({ phone: { contains: digits } });
    }
    return filters;
  }
}
