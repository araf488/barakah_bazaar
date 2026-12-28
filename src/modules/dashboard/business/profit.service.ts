import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../../common/constants/error-messages.constants';
import { Money } from '../../../common/money/money';
import { ServiceResponse, serviceFail, serviceOk } from '../../../common/types/service-response';
import { DashboardMessages, DashboardRange } from '../dashboard.constants';
import { resolvePeriod } from '../period';
import { percentOf, toPeriodDto } from './metric';
import { ProfitDto } from './profit.dto';
import { ProfitRepository } from './profit.repository';

/** The closest a coverage of some, but not all, units may be rounded to none or all. */
const LEAST_COVERAGE = 0.1;
const MOST_COVERAGE = 99.9;

/** Estimated gross profit on the orders delivered. For the owner only. */
@Injectable()
export class ProfitService {
  constructor(
    private readonly profit: ProfitRepository,
    @InjectPinoLogger(ProfitService.name) private readonly logger: PinoLogger,
  ) {}

  async getProfit(range: DashboardRange): Promise<ServiceResponse<ProfitDto>> {
    try {
      const period = resolvePeriod(range, new Date());
      const row = await this.profit.summarise(period.from, period.to);

      if (row === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
      }

      return serviceOk({
        period: toPeriodDto(period),
        revenuePoysha: Money.toJsonNumber(row.revenuePoysha),
        costPoysha: Money.toJsonNumber(row.costPoysha),
        profitPoysha: Money.toJsonNumber(row.revenuePoysha - row.costPoysha),
        coveragePercent: ProfitService.coverageOf(row.costedUnits, row.units),
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in ProfitService.getProfit');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  private static coverageOf(costed: number, units: number): number | null {
    if (units === 0) {
      return null;
    }
    const percent = percentOf(costed, units);
    return costed === 0 || costed === units
      ? percent
      : Math.min(MOST_COVERAGE, Math.max(LEAST_COVERAGE, percent));
  }
}
