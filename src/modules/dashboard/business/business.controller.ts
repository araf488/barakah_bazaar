import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../../common/types/authenticated-user';
import { unwrapOrThrow } from '../../../common/types/service-response';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { DashboardConstants } from '../dashboard.constants';
import { DashboardRangeQueryDto } from './business.dto';
import { CatalogReportDto } from './catalog-report.dto';
import { CatalogReportService } from './catalog-report.service';
import { CustomerReportDto, NewCustomersDto } from './customer-report.dto';
import { CustomerReportService } from './customer-report.service';
import { ProfitDto } from './profit.dto';
import { ProfitService } from './profit.service';
import { PromotionReportDto } from './promotion-report.dto';
import { PromotionReportService } from './promotion-report.service';
import { SalesDto } from './sales.dto';
import { SalesService } from './sales.service';

/** How the business is doing over a range, one route per section, each naming its own roles. */
@ApiTags('Admin')
@ApiBearerAuth()
@Controller(DashboardConstants.RouteBase)
export class BusinessController {
  constructor(
    private readonly sales: SalesService,
    private readonly catalog: CatalogReportService,
    private readonly promotions: PromotionReportService,
    private readonly customers: CustomerReportService,
    private readonly profit: ProfitService,
    @InjectPinoLogger(BusinessController.name) private readonly logger: PinoLogger,
  ) {}

  @Get('sales')
  @Roles(UserRole.SUPER_ADMIN, UserRole.OPS, UserRole.MARKETING)
  @ApiOperation({ summary: 'Orders and sales over a range, beside the period before' })
  @ApiResponse({ status: HttpStatus.OK, type: SalesDto })
  async getSales(
    @Query() query: DashboardRangeQueryDto,
    @CurrentUser() staff: AuthenticatedUser,
  ): Promise<SalesDto> {
    try {
      return unwrapOrThrow(await this.sales.getSales(query.range, staff.role));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in BusinessController.getSales');
      throw error;
    }
  }

  @Get('catalog')
  @Roles(UserRole.SUPER_ADMIN, UserRole.MARKETING)
  @ApiOperation({ summary: 'Best sellers, categories, products not selling, and ratings' })
  @ApiResponse({ status: HttpStatus.OK, type: CatalogReportDto })
  async getCatalog(@Query() query: DashboardRangeQueryDto): Promise<CatalogReportDto> {
    try {
      return unwrapOrThrow(await this.catalog.getCatalog(query.range));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in BusinessController.getCatalog');
      throw error;
    }
  }

  @Get('promotions')
  @Roles(UserRole.SUPER_ADMIN, UserRole.MARKETING)
  @ApiOperation({ summary: 'Promo codes running, and what the used ones brought in' })
  @ApiResponse({ status: HttpStatus.OK, type: PromotionReportDto })
  async getPromotions(@Query() query: DashboardRangeQueryDto): Promise<PromotionReportDto> {
    try {
      return unwrapOrThrow(await this.promotions.getPromotions(query.range));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in BusinessController.getPromotions');
      throw error;
    }
  }

  @Get('customers')
  @Roles(UserRole.SUPER_ADMIN, UserRole.MARKETING)
  @ApiOperation({ summary: 'First-time and returning customers, and abandoned baskets' })
  @ApiResponse({ status: HttpStatus.OK, type: CustomerReportDto })
  async getCustomers(@Query() query: DashboardRangeQueryDto): Promise<CustomerReportDto> {
    try {
      return unwrapOrThrow(await this.customers.getCustomers(query.range));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in BusinessController.getCustomers');
      throw error;
    }
  }

  @Get('profit')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Estimated gross profit on the orders delivered' })
  @ApiResponse({ status: HttpStatus.OK, type: ProfitDto })
  async getProfit(@Query() query: DashboardRangeQueryDto): Promise<ProfitDto> {
    try {
      return unwrapOrThrow(await this.profit.getProfit(query.range));
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in BusinessController.getProfit');
      throw error;
    }
  }

  @Get('new-customers')
  @Roles(UserRole.SUPER_ADMIN, UserRole.SUPPORT)
  @ApiOperation({ summary: 'The newest customer accounts, without contact details' })
  @ApiResponse({ status: HttpStatus.OK, type: NewCustomersDto })
  async getNewCustomers(): Promise<NewCustomersDto> {
    try {
      return unwrapOrThrow(await this.customers.getNewCustomers());
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in BusinessController.getNewCustomers');
      throw error;
    }
  }
}
