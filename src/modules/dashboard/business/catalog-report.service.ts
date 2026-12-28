import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../../common/constants/error-messages.constants';
import { Money } from '../../../common/money/money';
import { ServiceResponse, serviceFail, serviceOk } from '../../../common/types/service-response';
import {
  DashboardConstants,
  DashboardMessages,
  DashboardRange,
  DashboardThresholds,
  NotSellingRange,
} from '../dashboard.constants';
import { resolvePeriod } from '../period';
import { CatalogReportDto, RatingsDto, TopProductDto } from './catalog-report.dto';
import {
  CatalogReportRepository,
  LowRatingRow,
  RatingsRow,
  TopProductRow,
} from './catalog-report.repository';
import { roundToTenth, toMetric, toPeriodDto } from './metric';

/** What the shop sells: best sellers, categories, what sits on the shelf, and what buyers think. */
@Injectable()
export class CatalogReportService {
  constructor(
    private readonly catalog: CatalogReportRepository,
    @InjectPinoLogger(CatalogReportService.name) private readonly logger: PinoLogger,
  ) {}

  async getCatalog(range: DashboardRange): Promise<ServiceResponse<CatalogReportDto>> {
    try {
      const now = new Date();
      const period = resolvePeriod(range, now);
      const { from, to } = period;
      const [products, categories, notSelling, ratings, low] = await Promise.all([
        this.catalog.findTopProducts(period, DashboardConstants.TopProductRowLimit),
        this.catalog.findTopCategories(from, to, DashboardConstants.CategoryRowLimit),
        this.catalog.findNotSelling(
          resolvePeriod(NotSellingRange, now).from,
          now,
          DashboardConstants.NotSellingRowLimit,
        ),
        this.catalog.summariseRatings(from, to),
        this.catalog.findLowRatings(
          from,
          to,
          DashboardThresholds.LowRating,
          DashboardConstants.LowRatingRowLimit,
        ),
      ]);

      if (
        products === null ||
        categories === null ||
        notSelling === null ||
        ratings === null ||
        low === null
      ) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
      }

      return serviceOk({
        period: toPeriodDto(period),
        topProducts: products.map((row) => CatalogReportService.toTopProduct(row)),
        categories: categories.map(({ salesPoysha, ...category }) => ({
          ...category,
          salesPoysha: Money.toJsonNumber(salesPoysha),
        })),
        notSelling,
        ratings: CatalogReportService.toRatings(ratings, low),
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in CatalogReportService.getCatalog');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  private static toTopProduct(row: TopProductRow): TopProductDto {
    return {
      productId: row.productId,
      name: row.name,
      units: toMetric(row.units, row.previousUnits),
      salesPoysha: toMetric(
        Money.toJsonNumber(row.salesPoysha),
        Money.toJsonNumber(row.previousSalesPoysha),
      ),
    };
  }

  private static toRatings({ average, count }: RatingsRow, low: LowRatingRow[]): RatingsDto {
    return { average: average === null ? null : roundToTenth(average), count, low };
  }
}
