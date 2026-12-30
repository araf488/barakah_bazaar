import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../../common/constants/error-messages.constants';
import { Money } from '../../../common/money/money';
import { ServiceResponse, serviceFail, serviceOk } from '../../../common/types/service-response';
import { PaymentMethod, UserRole } from '../../../infra/prisma/prisma-client';
import { DashboardConstants, DashboardMessages, DashboardRange } from '../dashboard.constants';
import { bucketKeys, Period, resolvePeriod } from '../period';
import { CustomerReportRepository } from './customer-report.repository';
import { percentOf, toMetric, toPeriodDto } from './metric';
import { PaymentShareDto, SalesDto, SalesTrendPointDto } from './sales.dto';
import { HourRow, PaymentRow, SalesBucketRow, SalesRepository } from './sales.repository';

/** Who may see what the shop earns. Anyone else is sent no money field at all. */
const MONEY_ROLES: readonly UserRole[] = [UserRole.SUPER_ADMIN, UserRole.MARKETING];

/** Always listed, so a method nobody used reads as zero and does not vanish. */
const METHODS: readonly PaymentMethod[] = [
  PaymentMethod.CASH_ON_DELIVERY,
  PaymentMethod.SSLCOMMERZ,
];

/** No longer offered: listed after the others, and only in a period that has orders paid by it. */
const RETIRED_METHODS: readonly PaymentMethod[] = [PaymentMethod.BKASH];

const HOURS_PER_DAY = 24;
const HOUR_KEY_LENGTH = 2;

interface Totals {
  readonly orders: number;
  readonly salesPoysha: bigint;
  readonly placed: number;
  readonly cancelled: number;
}

const NOTHING: Totals = { orders: 0, salesPoysha: 0n, placed: 0, cancelled: 0 };

/** The dashboard's "how is the business doing": what was ordered, when, from where, paid how. */
@Injectable()
export class SalesService {
  constructor(
    private readonly sales: SalesRepository,
    private readonly customers: CustomerReportRepository,
    @InjectPinoLogger(SalesService.name) private readonly logger: PinoLogger,
  ) {}

  async getSales(range: DashboardRange, role: UserRole): Promise<ServiceResponse<SalesDto>> {
    try {
      const period = resolvePeriod(range, new Date());
      const { from, to, previousFrom, previousTo, bucket } = period;
      const seesMoney = MONEY_ROLES.includes(role);
      const [current, previous, payments, hours, areas, newCustomers] = await Promise.all([
        this.sales.findBuckets(from, to, bucket),
        this.sales.findBuckets(previousFrom, previousTo, bucket),
        this.sales.findPayments(from, to),
        this.sales.findHours(from, to),
        this.sales.findAreas(from, to, DashboardConstants.AreaRowLimit),
        seesMoney ? this.customers.countNew(period) : undefined,
      ]);

      if (
        current === null ||
        previous === null ||
        payments === null ||
        hours === null ||
        areas === null ||
        newCustomers === null
      ) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
      }

      const now = SalesService.total(current);
      const before = SalesService.total(previous);

      return serviceOk({
        period: toPeriodDto(period),
        orders: toMetric(now.orders, before.orders),
        cancellationRate: toMetric(
          percentOf(now.cancelled, now.placed),
          percentOf(before.cancelled, before.placed),
        ),
        trend: SalesService.toTrend(period, current, previous, seesMoney),
        payments: SalesService.methodsIn(payments).map((method) =>
          SalesService.toPayment(method, payments, seesMoney),
        ),
        hours: SalesService.toHours(hours),
        areas,
        ...(seesMoney ? SalesService.moneyMetrics(now, before) : {}),
        ...(newCustomers
          ? { newCustomers: toMetric(newCustomers.current, newCustomers.previous) }
          : {}),
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in SalesService.getSales');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** The totals come from the trend's own rows, so the headline and the chart cannot disagree. */
  private static total(rows: readonly SalesBucketRow[]): Totals {
    return rows.reduce<Totals>(
      (sum, row) => ({
        orders: sum.orders + row.orders,
        salesPoysha: sum.salesPoysha + row.salesPoysha,
        placed: sum.placed + row.placed,
        cancelled: sum.cancelled + row.cancelled,
      }),
      NOTHING,
    );
  }

  private static moneyMetrics(
    now: Totals,
    before: Totals,
  ): Pick<SalesDto, 'salesPoysha' | 'averageOrderPoysha'> {
    const average = ({ orders, salesPoysha }: Totals): number =>
      orders === 0 ? 0 : Math.round(Money.toJsonNumber(salesPoysha) / orders);

    return {
      salesPoysha: toMetric(
        Money.toJsonNumber(now.salesPoysha),
        Money.toJsonNumber(before.salesPoysha),
      ),
      averageOrderPoysha: toMetric(average(now), average(before)),
    };
  }

  /** Every bucket of the period, empty ones at zero, each beside the same step of the one before. */
  private static toTrend(
    period: Period,
    current: readonly SalesBucketRow[],
    previous: readonly SalesBucketRow[],
    seesMoney: boolean,
  ): SalesTrendPointDto[] {
    const currentByKey = new Map(current.map((row) => [row.key, row]));
    const previousByKey = new Map(previous.map((row) => [row.key, row]));
    const previousKeys = bucketKeys({
      ...period,
      from: period.previousFrom,
      to: period.previousTo,
    });

    return bucketKeys(period).map((key, index) => {
      const previousKey = previousKeys[index];
      const now = currentByKey.get(key) ?? NOTHING;
      const before = previousByKey.get(previousKey) ?? NOTHING;

      return {
        key,
        previousKey,
        orders: now.orders,
        previousOrders: before.orders,
        ...(seesMoney
          ? {
              salesPoysha: Money.toJsonNumber(now.salesPoysha),
              previousSalesPoysha: Money.toJsonNumber(before.salesPoysha),
            }
          : {}),
      };
    });
  }

  private static methodsIn(rows: readonly PaymentRow[]): PaymentMethod[] {
    const used = new Set(rows.map((row) => row.method));

    return [...METHODS, ...RETIRED_METHODS.filter((method) => used.has(method))];
  }

  private static toPayment(
    method: PaymentMethod,
    rows: readonly PaymentRow[],
    seesMoney: boolean,
  ): PaymentShareDto {
    const { orders, salesPoysha } = rows.find((row) => row.method === method) ?? NOTHING;

    return {
      method,
      orders,
      ...(seesMoney ? { salesPoysha: Money.toJsonNumber(salesPoysha) } : {}),
    };
  }

  private static toHours(rows: readonly HourRow[]): number[] {
    const byKey = new Map(rows.map((row) => [row.key, row.orders]));

    return Array.from(
      { length: HOURS_PER_DAY },
      (_, hour) => byKey.get(String(hour).padStart(HOUR_KEY_LENGTH, '0')) ?? 0,
    );
  }
}
