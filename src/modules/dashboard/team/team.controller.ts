import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Roles } from '../../../common/decorators/roles.decorator';
import { unwrapOrThrow } from '../../../common/types/service-response';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { DashboardRangeQueryDto } from '../business/business.dto';
import { DashboardConstants } from '../dashboard.constants';
import { ActivityService } from './activity.service';
import { ActivityPageDto, ActivityQueryDto, StaffReportDto } from './team.dto';
import { TeamService } from './team.service';

/** What the staff did. For the owner only: it names people and shows their sign-ins. */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller(DashboardConstants.RouteBase)
export class TeamController {
  constructor(
    private readonly team: TeamService,
    private readonly activity: ActivityService,
    @InjectPinoLogger(TeamController.name) private readonly logger: PinoLogger,
  ) {}

  @Get('staff')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Who is active, order speed over a range, and sign-in security' })
  @ApiResponse({ status: HttpStatus.OK, type: StaffReportDto })
  async getStaff(@Query() query: DashboardRangeQueryDto): Promise<StaffReportDto> {
    try {
      return unwrapOrThrow(await this.team.getStaff(query.range));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamController.getStaff');
      throw error;
    }
  }

  @Get('staff/feed')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'What staff did, newest first, a page at a time' })
  @ApiResponse({ status: HttpStatus.OK, type: ActivityPageDto })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'A cursor this API did not give' })
  async getFeed(@Query() query: ActivityQueryDto): Promise<ActivityPageDto> {
    try {
      return unwrapOrThrow(await this.activity.getFeed(query));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TeamController.getFeed');
      throw error;
    }
  }
}
