import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { AppConfigService } from '../../config';
import { Language, Prisma, User, UserRole } from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import { isEmailOn } from '../notification/gateways/email-sender.factory';
import {
  AccountGroup,
  AccountGroups,
  AdminAuditAction,
  AdminAuditActions,
  AdminAuditEntities,
  AdminConstants,
  AdminMessages,
} from './admin.constants';
import { AdminMapper } from './admin.mapper';
import {
  AccountChangeResult,
  AccountDecision,
  AdminUserRepository,
  DecideAccountChange,
} from './admin-user.repository';
import { AuditLogWriteData } from './audit-log.repository';
import { CustomerAccountDependencies } from './customer-account.dependencies';
import {
  AdminUserDetailDto,
  AdminUserDto,
  AdminUserQueryDto,
  ChangeRoleDto,
  CreateCustomerDto,
  CustomerCreatedDto,
  CustomerOrderDto,
} from './dto/admin-user.dto';

interface Actor {
  readonly id: string;
  readonly user: AuthenticatedUser;
}

/** Everything the second factor stores on the account. The recovery codes are their own table. */
const TWO_STEP_CLEARED = {
  totpSecretEncrypted: null,
  totpEnabledAt: null,
  totpLastUsedStep: null,
  totpFailedAttempts: 0,
  totpFirstFailedAt: null,
  totpLockedUntil: null,
} as const satisfies Prisma.UserUpdateInput;

const refuse = (status: HttpStatus, message: string): AccountDecision => ({
  kind: 'refuse',
  refusal: serviceFail(status, message),
});

/**
 * Staff-side account management.
 *
 * Two guards run before every mutation, and both exist to prevent lockout rather than to
 * enforce policy: a staff member may not act on their own account, and the last enabled
 * super admin may not be demoted or disabled. Without them one mistaken click leaves nobody
 * able to administer the system, recoverable only by hand-editing the database.
 *
 * Every change to an existing account also ends its sessions, and is decided while the account
 * is locked (see `AdminUserRepository.changeAccount`).
 *
 * SUPPORT works with customers only: it neither changes staff accounts nor sees them.
 */
@Injectable()
export class AdminUserService {
  constructor(
    private readonly repository: AdminUserRepository,
    private readonly authService: AuthService,
    private readonly accounts: CustomerAccountDependencies,
    @Inject(ConfigService) private readonly config: AppConfigService,
    @InjectPinoLogger(AdminUserService.name) private readonly logger: PinoLogger,
  ) {}

  async listUsers(
    user: AuthenticatedUser,
    query: AdminUserQueryDto,
  ): Promise<ServiceResponse<PaginatedResponseDto<AdminUserDto>>> {
    try {
      const group = AdminUserService.visibleGroup(user, query);
      if (!group.ok) {
        return group;
      }

      const page = await this.repository.findPage(query, group.data);

      if (page === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      return serviceOk(
        PaginatedResponseDto.of(
          AdminMapper.toAdminUsers(page.items),
          page.total,
          query.page,
          query.limit,
        ),
      );
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminUserService.listUsers');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** One account, with whether its email is proved and two-step sign-in is on. */
  async getUser(
    user: AuthenticatedUser,
    targetId: string,
  ): Promise<ServiceResponse<AdminUserDetailDto>> {
    try {
      const target = await this.visibleAccount(user, targetId);

      if (!target.ok) {
        return target;
      }

      const lastSeen = await this.repository.findLastSeen(targetId);

      return lastSeen === null
        ? serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable)
        : serviceOk(AdminMapper.toAdminUserDetail(target.data, lastSeen ?? null));
    } catch (error) {
      this.logger.error({ err: error, targetId }, 'Exception occurred in AdminUserService.getUser');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** The account's last few orders: number, date, status and total, and nothing else. */
  async listRecentOrders(
    user: AuthenticatedUser,
    targetId: string,
  ): Promise<ServiceResponse<CustomerOrderDto[]>> {
    try {
      const target = await this.visibleAccount(user, targetId);
      if (!target.ok) {
        return target;
      }

      const orders = await this.repository.findRecentOrders(targetId);

      return orders === null
        ? serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable)
        : serviceOk(AdminMapper.toCustomerOrders(orders));
    } catch (error) {
      this.logger.error(
        { err: error, targetId },
        'Exception occurred in AdminUserService.listRecentOrders',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Opens a customer account on someone's behalf.
   *
   * The account gets a random password nobody is ever told, so it cannot be signed into until
   * the customer chooses one through the ordinary password-reset email. The plaintext exists
   * only long enough to be hashed and is never kept or logged. The reset request runs after the
   * commit and its outcome is ignored: it never throws, and the account stands either way. The
   * answer says whether email is on at all, so staff know when the customer will get nothing.
   */
  async createCustomer(
    user: AuthenticatedUser,
    dto: CreateCustomerDto,
  ): Promise<ServiceResponse<CustomerCreatedDto>> {
    try {
      const actor = await this.resolveActor(user);
      if (!actor.ok) {
        return actor;
      }

      const email = dto.email.trim().toLowerCase();

      // Case-insensitive, and before the scrypt work: an existing address answers 409 cheaply.
      // The unique index still decides the lost race, below.
      const existing = await this.accounts.users.findByEmail(email);
      if (existing === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }
      if (existing !== undefined) {
        return serviceFail(HttpStatus.CONFLICT, AdminMessages.CustomerAlreadyExists);
      }

      const passwordHash = await this.accounts.hasher.hash(
        randomBytes(AdminConstants.PlaceholderPasswordBytes).toString('base64url'),
      );

      const result = await this.repository.createCustomerAudited(
        {
          email,
          fullName: dto.fullName.trim(),
          preferredLanguage: dto.preferredLanguage ?? Language.BN,
          passwordHash,
        },
        (created) =>
          AdminUserService.auditRow(actor.data, {
            action: AdminAuditActions.CustomerCreatedByStaff,
            entityId: created.id,
            before: undefined,
            after: AdminMapper.toAdminUser(created),
          }),
      );

      if (result === null) {
        // The create and its audit row rolled back together: the same answer every audited
        // write in this module gives, distinct from the lookup fault above.
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.AuditTrailUnavailable);
      }

      if (result.kind === 'exists') {
        return serviceFail(HttpStatus.CONFLICT, AdminMessages.CustomerAlreadyExists);
      }

      await this.requestPasswordSetup(email);

      return serviceOk({
        user: AdminMapper.toAdminUser(result.user),
        passwordSetupEmailQueued: isEmailOn(this.config),
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in AdminUserService.createCustomer');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Enables or disables an account.
   *
   * Disabling takes effect on the very next request: the session guard checks `isActive` against
   * the row every time. Either way the account's sessions end, so enabling it again does not
   * bring back a device that was signed in before.
   *
   * SUPPORT may do this to customers only.
   */
  async setAccountEnabled(
    user: AuthenticatedUser,
    targetId: string,
    enabled: boolean,
  ): Promise<ServiceResponse<AdminUserDto>> {
    try {
      return await this.change(user, targetId, (actor) => (target, otherSuperAdmins) => {
        if (user.role !== UserRole.SUPER_ADMIN && target.role !== UserRole.CUSTOMER) {
          return refuse(HttpStatus.FORBIDDEN, AdminMessages.StaffAccountNeedsSuperAdmin);
        }
        if (target.isActive === enabled) {
          return { kind: 'keep' };
        }
        if (!enabled && AdminUserService.isLastSuperAdmin(target, otherSuperAdmins)) {
          return refuse(HttpStatus.CONFLICT, AdminMessages.LastSuperAdmin);
        }

        return AdminUserService.write(
          actor,
          AdminUserService.enabledAction(target, enabled),
          target,
          { isActive: enabled },
        );
      });
    } catch (error) {
      this.logger.error(
        { err: error, targetId },
        'Exception occurred in AdminUserService.setAccountEnabled',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Changes a role.
   *
   * One write, and the `role` column is the whole of it: `SessionAuthGuard` reads the role from
   * that column on every request and no token carries a role claim. The account's sessions end
   * with it, because a session opened as a customer never passed the second factor staff need.
   */
  async changeRole(
    user: AuthenticatedUser,
    targetId: string,
    dto: ChangeRoleDto,
  ): Promise<ServiceResponse<AdminUserDto>> {
    try {
      return await this.change(user, targetId, (actor) => (target, otherSuperAdmins) => {
        if (target.role === dto.role) {
          return { kind: 'keep' };
        }
        if (AdminUserService.isLastSuperAdmin(target, otherSuperAdmins)) {
          return refuse(HttpStatus.CONFLICT, AdminMessages.LastSuperAdmin);
        }

        return AdminUserService.write(actor, AdminAuditActions.StaffRoleChanged, target, {
          role: dto.role,
        });
      });
    } catch (error) {
      this.logger.error(
        { err: error, targetId },
        'Exception occurred in AdminUserService.changeRole',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Ends every session of a staff member: a lost laptop, or someone leaving for the day. */
  async signOutStaff(
    user: AuthenticatedUser,
    targetId: string,
  ): Promise<ServiceResponse<AdminUserDto>> {
    try {
      return await this.change(user, targetId, (actor) => (target) => {
        if (target.role === UserRole.CUSTOMER) {
          return refuse(HttpStatus.CONFLICT, AdminMessages.NotStaffAccount);
        }

        return AdminUserService.write(actor, AdminAuditActions.StaffSignedOut, target, {});
      });
    } catch (error) {
      this.logger.error(
        { err: error, targetId },
        'Exception occurred in AdminUserService.signOutStaff',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Clears a staff member's second factor, for someone who lost both their phone and their
   * recovery codes. Their next sign-in, with the password alone, has to set it up again, so
   * whoever asks for this must be known to be that person.
   */
  async resetTwoStep(
    user: AuthenticatedUser,
    targetId: string,
  ): Promise<ServiceResponse<AdminUserDto>> {
    try {
      return await this.change(user, targetId, (actor) => (target) => {
        if (target.role === UserRole.CUSTOMER) {
          return refuse(HttpStatus.CONFLICT, AdminMessages.NotStaffAccount);
        }
        if (target.totpEnabledAt === null) {
          return refuse(HttpStatus.CONFLICT, AdminMessages.TwoStepNotSetUp);
        }

        const decision = AdminUserService.write(
          actor,
          AdminAuditActions.StaffTwoStepReset,
          target,
          TWO_STEP_CLEARED,
        );
        return { ...decision, clearRecoveryCodes: true };
      });
    } catch (error) {
      this.logger.error(
        { err: error, targetId },
        'Exception occurred in AdminUserService.resetTwoStep',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Asks for the password-setup email once the account is committed. A failure here must never
   * turn that committed create into an error: staff would retry and meet a 409 on a live
   * account. The address is deliberately not logged.
   */
  private async requestPasswordSetup(email: string): Promise<void> {
    try {
      await this.accounts.passwordReset.request(email);
    } catch (error) {
      this.logger.warn(
        { err: error },
        'Password setup request failed after customer creation; the account stands',
      );
    }
  }

  // ── Guards ────────────────────────────────────────────────────────────────

  private async resolveActor(user: AuthenticatedUser): Promise<ServiceResponse<Actor>> {
    const resolved = await this.authService.resolveActiveUserId(user);

    if (!resolved.ok) {
      return resolved;
    }

    return serviceOk({ id: resolved.data, user });
  }

  /**
   * Which accounts the list may hold. SUPPORT is told no when it asks for staff, rather than
   * being shown customers it did not ask for.
   */
  private static visibleGroup(
    user: AuthenticatedUser,
    query: AdminUserQueryDto,
  ): ServiceResponse<AccountGroup | undefined> {
    if (user.role === UserRole.SUPER_ADMIN) {
      return serviceOk(query.group);
    }

    const asksForStaff =
      query.group === AccountGroups.Staff ||
      (query.role !== undefined && query.role !== UserRole.CUSTOMER);

    return asksForStaff
      ? serviceFail(HttpStatus.FORBIDDEN, AdminMessages.StaffAccountHidden)
      : serviceOk(AccountGroups.Customer);
  }

  /** The account, when there is one and the caller may see it. */
  private async visibleAccount(
    user: AuthenticatedUser,
    targetId: string,
  ): Promise<ServiceResponse<User>> {
    const target = await this.repository.findById(targetId);

    if (target === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }
    if (target === undefined) {
      return AdminUserService.noSuchUser();
    }
    if (user.role !== UserRole.SUPER_ADMIN && target.role !== UserRole.CUSTOMER) {
      return serviceFail(HttpStatus.FORBIDDEN, AdminMessages.StaffAccountHidden);
    }

    return serviceOk(target);
  }

  /**
   * The one way an existing account is changed: never your own, and decided by `decideFor` while
   * the account is locked.
   */
  private async change(
    user: AuthenticatedUser,
    targetId: string,
    decideFor: (actor: Actor) => DecideAccountChange,
  ): Promise<ServiceResponse<AdminUserDto>> {
    const actor = await this.resolveActor(user);
    if (!actor.ok) {
      return actor;
    }

    if (targetId === actor.data.id) {
      return serviceFail(HttpStatus.FORBIDDEN, AdminMessages.CannotActOnSelf);
    }

    return AdminUserService.answer(
      await this.repository.changeAccount(targetId, decideFor(actor.data)),
    );
  }

  /** Whether removing this account's access would leave nobody able to administer the system. */
  private static isLastSuperAdmin(target: User, otherSuperAdmins: number): boolean {
    return target.role === UserRole.SUPER_ADMIN && target.isActive && otherSuperAdmins === 0;
  }

  private static enabledAction(target: User, enabled: boolean): AdminAuditAction {
    if (target.role === UserRole.CUSTOMER) {
      return enabled ? AdminAuditActions.CustomerEnabled : AdminAuditActions.CustomerDisabled;
    }

    return enabled ? AdminAuditActions.StaffEnabled : AdminAuditActions.StaffDisabled;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  /** The write itself, with an audit row that also says how many sessions it ended. */
  private static write(
    actor: Actor,
    action: AdminAuditAction,
    before: User,
    data: Prisma.UserUpdateInput,
  ): Extract<AccountDecision, { kind: 'write' }> {
    return {
      kind: 'write',
      data,
      audit: (updated, sessionsEnded) =>
        AdminUserService.auditRow(actor, {
          action,
          entityId: updated.id,
          before: AdminMapper.toAdminUser(before),
          after: { ...AdminMapper.toAdminUser(updated), sessionsEnded },
        }),
    };
  }

  /**
   * Builds the audit row. `before`/`after` must be allowlisted DTOs, never raw `User` rows —
   * the row carries the password hash and the encrypted TOTP secret.
   */
  private static auditRow(
    actor: Actor,
    entry: { action: string; entityId: string; before: unknown; after: unknown },
  ): AuditLogWriteData {
    return {
      actorId: actor.id,
      actorEmail: actor.user.email ?? null,
      actorRole: actor.user.role,
      action: entry.action,
      entityType: AdminAuditEntities.User,
      entityId: entry.entityId,
      before: AdminUserService.toJson(entry.before),
      after: AdminUserService.toJson(entry.after),
      requestId: null,
    };
  }

  private static toJson(value: unknown): AuditLogWriteData['before'] {
    if (value === undefined || value === null) {
      return undefined;
    }

    return JSON.parse(
      JSON.stringify(value, (_key, item: unknown) =>
        typeof item === 'bigint' ? Number(item) : item,
      ),
    ) as AuditLogWriteData['before'];
  }

  private static noSuchUser(): ServiceResponse<never> {
    return serviceFail(
      HttpStatus.NOT_FOUND,
      formatMessage(ErrorMessageTemplates.NotFound, AdminConstants.UserResourceName),
    );
  }

  private static answer(result: AccountChangeResult): ServiceResponse<AdminUserDto> {
    if (result === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.AuditTrailUnavailable);
    }

    if (result === undefined) {
      return AdminUserService.noSuchUser();
    }

    return result.kind === 'refused'
      ? result.refusal
      : serviceOk(AdminMapper.toAdminUser(result.user));
  }
}
