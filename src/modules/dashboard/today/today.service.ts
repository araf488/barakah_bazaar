import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../../common/constants/error-messages.constants';
import { DAY_MS, dhakaDate, dhakaMinuteOfDay, dhakaToday } from '../../../common/time/dhaka-clock';
import { ServiceResponse, serviceFail, serviceOk } from '../../../common/types/service-response';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { PaymentService } from '../../payment/payment.service';
import { DashboardConstants, DashboardMessages, DashboardThresholds } from '../dashboard.constants';
import { ExpiringRow, StockRepository } from './stock.repository';
import {
  ExpiringBatchDto,
  ProblemsDto,
  QueueItemDto,
  SlotTodayDto,
  StockAlertsDto,
  TodayDto,
  WaitingReviewsDto,
} from './today.dto';
import { ProblemCutoffs, QueueRow, SlotRow, TodayRepository } from './today.repository';

const MINUTE_MS = 60_000;

/** The dashboard's "what do we do now": what to send, what is stuck, what is running out. */
@Injectable()
export class TodayService {
  constructor(
    private readonly today: TodayRepository,
    private readonly stock: StockRepository,
    private readonly payments: PaymentService,
    @InjectPinoLogger(TodayService.name) private readonly logger: PinoLogger,
  ) {}

  async getToday(): Promise<ServiceResponse<TodayDto>> {
    try {
      const now = new Date();
      const day = dhakaDate(now);
      const [slots, queue] = await Promise.all([
        this.today.findSlots(day, dhakaToday(now).getUTCDay()),
        this.today.findQueue(day, DashboardConstants.QueueRowLimit),
      ]);

      if (slots === null || queue === null) {
        return TodayService.unavailable();
      }

      const minute = dhakaMinuteOfDay(now);
      return serviceOk({
        generatedAt: now.toISOString(),
        slots: slots.map((slot) => TodayService.toSlot(slot, minute)),
        queue: { total: queue.total, items: queue.items.map((row) => TodayService.toItem(row)) },
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayService.getToday');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Support sees stuck orders and failed messages, and is sent no payment counts at all. */
  async getProblems(role: UserRole): Promise<ServiceResponse<ProblemsDto>> {
    try {
      const counts = await this.today.countProblems(TodayService.cutoffs(Date.now()));

      if (counts === null) {
        return TodayService.unavailable();
      }

      const { unpaidBkash, ...problems } = counts;
      if (role === UserRole.SUPPORT) {
        return serviceOk(problems);
      }

      const stuckRefunds = await this.payments.countStuckRefunds();
      return stuckRefunds.ok
        ? serviceOk({ ...problems, unpaidBkash, stuckRefunds: stuckRefunds.data })
        : TodayService.unavailable();
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayService.getProblems');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async getStock(): Promise<ServiceResponse<StockAlertsDto>> {
    try {
      const now = new Date();
      const take = DashboardConstants.StockRowLimit;
      const [outOfStock, low, expiring] = await Promise.all([
        this.stock.findOutOfStock(now, take),
        this.stock.findLow(now, DashboardThresholds.LowStockUnits, take),
        this.stock.findExpiring(
          new Date(now.getTime() + DashboardThresholds.ExpiringDays * DAY_MS),
          take,
        ),
      ]);

      if (outOfStock === null || low === null || expiring === null) {
        return TodayService.unavailable();
      }

      return serviceOk({
        outOfStock,
        low,
        expiring: {
          total: expiring.total,
          items: expiring.items.map((row) => TodayService.toBatch(row, now)),
        },
      });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayService.getStock');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async getReviews(): Promise<ServiceResponse<WaitingReviewsDto>> {
    try {
      const found = await this.today.findWaitingReviews();

      return found === null
        ? TodayService.unavailable()
        : serviceOk({
            waiting: found.waiting,
            oldestCreatedAt: found.oldestCreatedAt?.toISOString() ?? null,
          });
    } catch (error) {
      this.logger.error({ err: error }, 'Exception occurred in TodayService.getReviews');
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  private static cutoffs(nowMs: number): ProblemCutoffs {
    const ago = (minutes: number): Date => new Date(nowMs - minutes * MINUTE_MS);

    return {
      unconfirmedBefore: ago(DashboardThresholds.Unconfirmed),
      pickingBefore: ago(DashboardThresholds.Picking),
      dispatchedBefore: ago(DashboardThresholds.Dispatched),
      unpaidBefore: ago(DashboardThresholds.UnpaidBkash),
      failedAfter: ago(DashboardThresholds.FailedMessages),
    };
  }

  private static toSlot(slot: SlotRow, minute: number): SlotTodayDto {
    const { cutoffMinutes, ...shown } = slot;

    return {
      ...shown,
      minutesToCutoff: slot.startMinute - cutoffMinutes - minute,
      atRisk: slot.open > 0 && slot.startMinute - minute < DashboardThresholds.SlotAlert,
    };
  }

  private static toItem(row: QueueRow): QueueItemDto {
    return { ...row, placedAt: row.placedAt.toISOString() };
  }

  private static toBatch(row: ExpiringRow, now: Date): ExpiringBatchDto {
    const urgentUntil = now.getTime() + DashboardThresholds.ExpiringUrgentDays * DAY_MS;

    return {
      ...row,
      expiresAt: row.expiresAt.toISOString(),
      urgent: row.expiresAt.getTime() <= urgentUntil,
    };
  }

  private static unavailable(): ServiceResponse<never> {
    return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, DashboardMessages.Unavailable);
  }
}
