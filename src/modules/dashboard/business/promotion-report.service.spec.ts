import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { PromotionReportRepository } from './promotion-report.repository';
import { PromotionReportService } from './promotion-report.service';

/** 08:30 on Monday 28 December in Dhaka. */
const NOW = new Date('2026-12-28T02:30:00.000Z');

describe('PromotionReportService', () => {
  let promotions: { countRunning: jest.Mock; findTop: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: PromotionReportService;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    promotions = {
      countRunning: jest.fn().mockResolvedValue({ running: 5, endingSoon: 2 }),
      findTop: jest.fn().mockResolvedValue([
        {
          promotionId: 'pr1',
          code: 'EID25',
          redemptions: 3,
          discountPoysha: 7_500n,
          salesPoysha: 90_000n,
        },
      ]),
    };
    logger = createMockLogger();
    service = new PromotionReportService(
      promotions as unknown as PromotionReportRepository,
      logger,
    );
  });
  afterEach(() => jest.useRealTimers());

  it('reports the codes, money as plain numbers', async () => {
    await expect(service.getPromotions('7d')).resolves.toEqual({
      ok: true,
      data: {
        period: expect.objectContaining({ range: '7d' }),
        running: 5,
        endingSoon: 2,
        top: [
          {
            promotionId: 'pr1',
            code: 'EID25',
            redemptions: 3,
            discountPoysha: 7_500,
            salesPoysha: 90_000,
          },
        ],
      },
    });
    expect(promotions.findTop).toHaveBeenCalledWith(new Date('2026-12-21T18:00:00.000Z'), NOW, 5);
  });

  it('calls a code ending soon within seven days', async () => {
    await service.getPromotions('90d');

    expect(promotions.countRunning).toHaveBeenCalledWith(NOW, new Date('2027-01-04T02:30:00.000Z'));
  });

  it.each(['countRunning', 'findTop'] as const)(
    'answers 503 when %s could not be read',
    async (read) => {
      promotions[read].mockResolvedValue(null);

      await expect(service.getPromotions('7d')).resolves.toEqual({
        ok: false,
        status: 503,
        message: 'Could not load this part of the dashboard. Please try again.',
      });
    },
  );

  it('turns an unexpected fault into a logged 500', async () => {
    promotions.findTop.mockRejectedValue(new Error('boom'));

    await expect(service.getPromotions('7d')).resolves.toEqual({
      ok: false,
      status: 500,
      message: 'Something went wrong on our end. Please try again.',
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
