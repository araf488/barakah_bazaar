import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { BangladeshPhone } from '../../common/phone/bangladesh-phone';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { User } from '../../infra/prisma/prisma-client';
import { AuthMessages } from '../auth/auth.constants';
import { AuthMapper } from '../auth/auth.mapper';
import { AuthService } from '../auth/auth.service';
import { UserProfileDto } from '../auth/dto/user-profile.dto';
import {
  AdminAuditActions,
  AdminAuditEntities,
  AdminConstants,
  AdminMessages,
} from './admin.constants';
import { AuditLogWriteData } from './audit-log.repository';
import { UpdateStaffProfileDto } from './dto/staff-profile.dto';
import { StaffProfileRepository, StaffProfileResult } from './staff-profile.repository';

/**
 * A staff member's own profile.
 *
 * Whose it is comes from the verified token, never from the request. Unlike a customer's phone,
 * theirs is saved without a texted code: it is where colleagues reach them and does not sign
 * anybody in, since phone sign-in takes a confirmed number.
 */
@Injectable()
export class StaffProfileService {
  constructor(
    private readonly repository: StaffProfileRepository,
    private readonly authService: AuthService,
    @InjectPinoLogger(StaffProfileService.name) private readonly logger: PinoLogger,
  ) {}

  async update(
    user: AuthenticatedUser,
    dto: UpdateStaffProfileDto,
  ): Promise<ServiceResponse<UserProfileDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }
      const phone = dto.phone === null ? null : BangladeshPhone.normalize(dto.phone);
      const result = await this.repository.updateAudited(
        owner.data,
        { fullName: dto.fullName, phone },
        (before, after) => StaffProfileService.auditRow(user, before, after),
      );
      return StaffProfileService.answer(result);
    } catch (error) {
      this.logger.error(
        { err: error, userId: user.userId },
        'Exception occurred in StaffProfileService.update',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Field by field: a raw `User` row carries the password hash and the encrypted TOTP secret. */
  private static auditRow(actor: AuthenticatedUser, before: User, after: User): AuditLogWriteData {
    return {
      actorId: after.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: AdminAuditActions.StaffProfileUpdated,
      entityType: AdminAuditEntities.User,
      entityId: after.id,
      before: { fullName: before.fullName, phone: before.phone },
      after: { fullName: after.fullName, phone: after.phone },
      requestId: null,
    };
  }

  private static answer(result: StaffProfileResult): ServiceResponse<UserProfileDto> {
    if (result === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.AuditTrailUnavailable);
    }
    if (result === undefined) {
      return serviceFail(
        HttpStatus.NOT_FOUND,
        formatMessage(ErrorMessageTemplates.NotFound, AdminConstants.UserResourceName),
      );
    }
    return result.kind === 'phone-in-use'
      ? serviceFail(HttpStatus.CONFLICT, AuthMessages.PhoneInUse)
      : serviceOk(AuthMapper.toProfile(result.user));
  }
}
