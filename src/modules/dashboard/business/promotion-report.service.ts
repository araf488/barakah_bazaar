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
import { toPeriodDto } from './metric';
import { PromotionReportDto } from './promotion-report.dto';
import { PromotionReportRepository } from './promotion-report.repository';

/** Which promo codes run, which are about to stop, and what the used ones brought in. */
@Injectable()
export class PromotionReportService {
  constructor(
    private readonly promotions: PromotionReportRepository,
    @InjectPinoLogger(PromotionReportService.name) private readonly logger: PinoLogger,
  ) {}

  async getPromotions(range: DashboardRange): Promise<ServiceResponse<PromotionReportDto>> {
    try {
      const now = new Date();
      const period = resolvePeriod(range, now);
      const endingBy = new Date(now.getTime() + DashboardThresholds.PromotionEndingDays * DAY_MS);
      const [counts, top] = await Promise.all([
        this.promotions.countRunning(now, endingBy),
        this.promotions.findTop(period.from, period.to, DashboardConstants.TopPromotionRowLimit),
      ]);

      if (counts === null || top === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
      }

      return serviceOk({
        period: toPeriodDto(period),
        running: counts.running,
        endingSoon: counts.endingSoon,
        top: top.map(({ discountPoysha, salesPoysha, ...row }) => ({
          ...row,
          discountPoysha: Money.toJsonNumber(discountPoysha),
          salesPoysha: Money.toJsonNumber(salesPoysha),
        })),
      });
    } catch (error) {
      this.logger.error(
        { err: error },
        'Exception occurred in PromotionReportService.getPromotions',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }
}
