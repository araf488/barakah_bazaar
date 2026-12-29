import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AuthModule } from '../auth/auth.module';
import { PaymentModule } from '../payment/payment.module';
import { BusinessController } from './business/business.controller';
import { CatalogReportRepository } from './business/catalog-report.repository';
import { CatalogReportService } from './business/catalog-report.service';
import { CustomerReportRepository } from './business/customer-report.repository';
import { CustomerReportService } from './business/customer-report.service';
import { ProfitRepository } from './business/profit.repository';
import { ProfitService } from './business/profit.service';
import { PromotionReportRepository } from './business/promotion-report.repository';
import { PromotionReportService } from './business/promotion-report.service';
import { SalesRepository } from './business/sales.repository';
import { SalesService } from './business/sales.service';
import { ActivityRepository } from './team/activity.repository';
import { ActivityService } from './team/activity.service';
import { TeamController } from './team/team.controller';
import { TeamRepository } from './team/team.repository';
import { TeamService } from './team/team.service';
import { StockRepository } from './today/stock.repository';
import { TodayController } from './today/today.controller';
import { TodayRepository } from './today/today.repository';
import { TodayService } from './today/today.service';

/**
 * The staff portal's Overview page: one read-only GET route per section, each with its own
 * `@Roles`. Read `README.md` here before adding a number to it.
 *
 * PaymentModule is imported for the count of stuck refunds, whose definition it owns, and AdminModule
 * for the names of what the activity feed points at.
 */
@Module({
  imports: [AdminModule, AuthModule, PaymentModule],
  controllers: [TodayController, BusinessController, TeamController],
  providers: [
    TodayService,
    TodayRepository,
    StockRepository,
    SalesService,
    SalesRepository,
    CatalogReportService,
    CatalogReportRepository,
    PromotionReportService,
    PromotionReportRepository,
    CustomerReportService,
    CustomerReportRepository,
    ProfitService,
    ProfitRepository,
    TeamService,
    TeamRepository,
    ActivityService,
    ActivityRepository,
  ],
})
export class DashboardModule {}
