import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../../common/types/service-response';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { DashboardConstants } from '../dashboard.constants';
import { ProblemsDto, StockAlertsDto, TodayDto, WaitingReviewsDto } from './today.dto';
import { TodayService } from './today.service';

/**
 * What needs doing now, one route per section so that each names its own roles and one failing
 * section never takes the page with it.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller(DashboardConstants.RouteBase)
export class TodayController {
  constructor(
    private readonly service: TodayService,
    @InjectPinoLogger(TodayController.name) private readonly logger: PinoLogger,
  ) {}

  @Get('today')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OPS, UserRole.WAREHOUSE)
  @ApiOperation({ summary: "Today's delivery slots, and the orders to send, most urgent first" })
  @ApiResponse({ status: HttpStatus.OK, type: TodayDto })
  async getToday(): Promise<TodayDto> {
    try {
      return unwrapOrThrow(await this.service.getToday());
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayController.getToday');
      throw error;
    }
  }

  @Get('problems')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OPS, UserRole.SUPPORT)
  @ApiOperation({ summary: 'How many orders, payments and messages are stuck' })
  @ApiResponse({ status: HttpStatus.OK, type: ProblemsDto })
  async getProblems(@CurrentUser() staff: AuthenticatedUser): Promise<ProblemsDto> {
    try {
      return unwrapOrThrow(await this.service.getProblems(staff.role));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayController.getProblems');
      throw error;
    }
  }

  @Get('stock')
  @Roles(UserRole.SUPER_ADMIN, UserRole.WAREHOUSE)
  @ApiOperation({ summary: 'What has run out, is running low or is about to expire' })
  @ApiResponse({ status: HttpStatus.OK, type: StockAlertsDto })
  async getStock(): Promise<StockAlertsDto> {
    try {
      return unwrapOrThrow(await this.service.getStock());
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayController.getStock');
      throw error;
    }
  }

  @Get('reviews')
  @Roles(UserRole.SUPER_ADMIN, UserRole.MARKETING)
  @ApiOperation({ summary: 'How many reviews wait for a decision, and since when' })
  @ApiResponse({ status: HttpStatus.OK, type: WaitingReviewsDto })
  async getReviews(): Promise<WaitingReviewsDto> {
    try {
      return unwrapOrThrow(await this.service.getReviews());
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayController.getReviews');
      throw error;
    }
  }
}
