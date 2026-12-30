import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { PrismaErrorCodes } from '../../common/constants/app.constants';
import { Prisma, User } from '../../infra/prisma/prisma-client';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuthTokens } from '../auth/auth.constants';
import { SessionCachePort } from '../auth/sessions/session-cache.port';
import { AuditLogRepository, AuditLogWriteData } from './audit-log.repository';

/** What a staff member may change about themselves. The phone is in its stored form. */
export type StaffProfileData = Pick<User, 'fullName' | 'phone'>;

/** `undefined` = no such user; `null` = the transaction failed and nothing was applied. */
export type StaffProfileResult =
  | { readonly kind: 'changed'; readonly user: User }
  /** It already is as asked: nothing is written. */
  | { readonly kind: 'unchanged'; readonly user: User }
  | { readonly kind: 'phone-in-use' }
  | null
  | undefined;

/** A staff member's own name and phone, each change with its audit row. */
@Injectable()
export class StaffProfileRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogRepository,
    @Inject(AuthTokens.SessionCache) private readonly sessionCache: SessionCachePort,
    @InjectPinoLogger(StaffProfileRepository.name) private readonly logger: PinoLogger,
  ) {}

  /** Writes the profile and its audit row in ONE transaction. No session ends with it. */
  async updateAudited(
    userId: string,
    data: StaffProfileData,
    audit: (before: User, after: User) => AuditLogWriteData,
  ): Promise<StaffProfileResult> {
    try {
      const result = await this.prisma.$transaction((tx) =>
        this.updateWithin(tx, userId, data, audit),
      );
      if (result?.kind === 'changed') {
        await this.dropCachedSessions(userId);
      }
      return result;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === PrismaErrorCodes.UniqueConstraint
      ) {
        // `users.phone` is the only unique column this transaction writes.
        this.logger.info({ userId }, 'Staff profile update found the number on another account');
        return { kind: 'phone-in-use' };
      }
      this.logger.error(
        { err: error, userId },
        'Exception occurred in StaffProfileRepository.updateAudited',
      );
      return null;
    }
  }

  private async updateWithin(
    tx: Prisma.TransactionClient,
    userId: string,
    data: StaffProfileData,
    audit: (before: User, after: User) => AuditLogWriteData,
  ): Promise<Exclude<StaffProfileResult, null>> {
    // Locked first, so the audit row's "before" is what this write replaces.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    const before = await tx.user.findUnique({ where: { id: userId } });
    if (before === null) {
      return undefined;
    }
    const hasNewPhone = data.phone !== before.phone;
    if (!hasNewPhone && data.fullName === before.fullName) {
      return { kind: 'unchanged', user: before };
    }
    const user = await tx.user.update({
      where: { id: userId },
      // A new number has not been confirmed by a texted code, whatever the old one was.
      data: { ...data, ...(hasNewPhone ? { phoneVerifiedAt: null } : {}) },
    });
    await this.auditLog.appendWithin(tx, audit(before, user));
    return { kind: 'changed', user };
  }

  /** The write is committed; a failed cache bump only delays the cached phone. */
  private async dropCachedSessions(userId: string): Promise<void> {
    try {
      await this.sessionCache.invalidateUser(userId);
    } catch (error) {
      this.logger.warn(
        { err: error, userId },
        'Session cache not cleared after a staff profile update; the change stands',
      );
    }
  }
}
