import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../../common/constants/error-messages.constants';
import { Money } from '../../../common/money/money';
import { DAY_MS } from '../../../common/time/dhaka-clock';
import { ServiceResponse, serviceFail, serviceOk } from '../../../common/types/service-response';
import {
  DashboardConstants,
  DashboardMessages,
  DashboardRange,
  DashboardThresholds,
} from '../dashboard.constants';
import { resolvePeriod } from '../period';
import { CustomerReportDto, NewCustomerDto, NewCustomersDto } from './customer-report.dto';
import { CustomerReportRepository, NewCustomerRow } from './customer-report.repository';
import { percentOf, toPeriodDto } from './metric';

/** Who is buying: the newest accounts, first orders against repeat ones, and baskets left behind. */
@Injectable()
export class CustomerReportService {
  constructor(
    private readonly customers: CustomerReportRepository,
    @InjectPinoLogger(CustomerReportService.name) private readonly logger: PinoLogger,
  ) {}

  async getCustomers(range: DashboardRange): Promise<ServiceResponse<CustomerReportDto>> {
    try {
      const now = new Date();
      const period = resolvePeriod(range, now);
      const daysAgo = (days: number): Date => new Date(now.getTime() - days * DAY_MS);
      const [buyers, carts] = await Promise.all([
        this.customers.countOrdering(period.from, period.to),
        this.customers.findAbandonedCarts(
          daysAgo(DashboardThresholds.AbandonedCartUntilDays),
          daysAgo(DashboardThresholds.AbandonedCartAfterDays),
        ),
      ]);

      if (buyers === null || carts === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
      }

      const { ordering, returning } = buyers;
      return serviceOk({
        period: toPeriodDto(period),
        firstTime: ordering - returning,
        returning,
        repeatRate: ordering === 0 ? null : percentOf(returning, ordering),
        abandonedCarts: {
          count: carts.count,
          valuePoysha: Money.toJsonNumber(carts.valuePoysha),
        },
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in CustomerReportService.getCustomers');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async getNewCustomers(): Promise<ServiceResponse<NewCustomersDto>> {
    try {
      const rows = await this.customers.findNewest(DashboardConstants.NewCustomerRowLimit);

      return rows === null
        ? serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable)
        : serviceOk({ items: rows.map((row) => CustomerReportService.toNewCustomer(row)) });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in CustomerReportService.getNewCustomers',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  private static toNewCustomer(row: NewCustomerRow): NewCustomerDto {
    return {
      id: row.id,
      fullName: row.fullName,
      createdAt: row.createdAt.toISOString(),
      emailVerified: row.emailVerifiedAt !== null,
      phoneVerified: row.phoneVerifiedAt !== null,
    };
  }
}
