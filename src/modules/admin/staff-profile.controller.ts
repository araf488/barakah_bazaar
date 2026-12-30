import { Body, Controller, HttpStatus, Put, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../common/constants/error-messages.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../common/types/service-response';
import { UserProfileDto } from '../auth/dto/user-profile.dto';
import { AdminConstants, StaffRoles } from './admin.constants';
import { UpdateStaffProfileDto } from './dto/staff-profile.dto';
import { StaffProfileService } from './staff-profile.service';

/**
 * The signed-in staff member's own profile, for every staff role. The read is `GET /auth/me`.
 *
 * Apart from `AdminUserController`, which acts on somebody else's account and refuses one's own.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@Roles(...StaffRoles)
@Controller(`${AdminConstants.RouteBase}/me`)
export class StaffProfileController {
  constructor(
    private readonly profile: StaffProfileService,
    @InjectPinoLogger(StaffProfileController.name) private readonly logger: PinoLogger,
  ) {}

  @Put()
  @ApiOperation({ summary: "Replace the caller's own name and phone" })
  @ApiResponse({ status: HttpStatus.OK, type: UserProfileDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Invalid payload' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Not a staff account' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Number on another account' })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'Database fault, or the audit row could not be recorded',
  })
  async update(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: UpdateStaffProfileDto,
  ): Promise<UserProfileDto> {
    try {
      if (!user) {
        throw new UnauthorizedException(ErrorMessages.MissingAccessToken);
      }
      return unwrapOrThrow(await this.profile.update(user, dto));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in StaffProfileController.update');
      throw error;
    }
  }
}
