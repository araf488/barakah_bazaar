import { HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { MetadataKeys } from '../../../common/constants/app.constants';
import { AuthenticatedUser } from '../../../common/types/authenticated-user';
import { UserRole } from '../../../infra/prisma/prisma-client';
import { BusinessController } from './business.controller';
import { CatalogReportService } from './catalog-report.service';
import { CustomerReportService } from './customer-report.service';
import { ProfitService } from './profit.service';
import { PromotionReportService } from './promotion-report.service';
import { SalesService } from './sales.service';

const staff: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-1',
  email: 'ops@barakahbazaar.com.bd',
  role: UserRole.OPS,
};
const RANGE = { range: '7d' } as const;

describe('BusinessController', () => {
  let sales: { getSales: jest.Mock };
  let catalog: { getCatalog: jest.Mock };
  let promotions: { getPromotions: jest.Mock };
  let customers: { getCustomers: jest.Mock; getNewCustomers: jest.Mock };
  let profit: { getProfit: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let controller: BusinessController;

  beforeEach(() => {
    sales = { getSales: jest.fn() };
    catalog = { getCatalog: jest.fn() };
    promotions = { getPromotions: jest.fn() };
    customers = { getCustomers: jest.fn(), getNewCustomers: jest.fn() };
    profit = { getProfit: jest.fn() };
    logger = createMockLogger();
    controller = new BusinessController(
      sales as unknown as SalesService,
      catalog as unknown as CatalogReportService,
      promotions as unknown as PromotionReportService,
      customers as unknown as CustomerReportService,
      profit as unknown as ProfitService,
      logger,
    );
  });

  it.each([
    ['getSales', ['SUPER_ADMIN', 'OPS', 'MARKETING']],
    ['getCatalog', ['SUPER_ADMIN', 'MARKETING']],
    ['getPromotions', ['SUPER_ADMIN', 'MARKETING']],
    ['getCustomers', ['SUPER_ADMIN', 'MARKETING']],
    ['getNewCustomers', ['SUPER_ADMIN', 'SUPPORT']],
    ['getProfit', ['SUPER_ADMIN']],
  ] as const)('%s is for %j only', (route, roles) => {
    expect(new Reflector().get(MetadataKeys.Roles, BusinessController.prototype[route])).toEqual(
      roles,
    );
  });

  it('asks for the sales as the caller’s role, which decides whether money is sent', async () => {
    const data = { orders: 1 };
    sales.getSales.mockResolvedValue({ ok: true, data });

    await expect(controller.getSales(RANGE, staff)).resolves.toBe(data);
    expect(sales.getSales).toHaveBeenCalledWith('7d', 'OPS');
  });

  const reports: [string, () => jest.Mock, () => Promise<unknown>, unknown[]][] = [
    ['getCatalog', () => catalog.getCatalog, () => controller.getCatalog(RANGE), ['7d']],
    [
      'getPromotions',
      () => promotions.getPromotions,
      () => controller.getPromotions(RANGE),
      ['7d'],
    ],
    ['getCustomers', () => customers.getCustomers, () => controller.getCustomers(RANGE), ['7d']],
    ['getNewCustomers', () => customers.getNewCustomers, () => controller.getNewCustomers(), []],
    ['getProfit', () => profit.getProfit, () => controller.getProfit(RANGE), ['7d']],
  ];

  it.each(reports)('%s hands its report over', async (_name, service, call, asked) => {
    const data = { period: '7d' };
    service().mockResolvedValue({ ok: true, data });

    await expect(call()).resolves.toBe(data);
    expect(service()).toHaveBeenCalledWith(...asked);
  });

  it.each<[string, () => jest.Mock, () => Promise<unknown>]>([
    ['getSales', () => sales.getSales, () => controller.getSales(RANGE, staff)],
    ...reports.map(([name, service, call]): [string, () => jest.Mock, () => Promise<unknown>] => [
      name,
      service,
      call,
    ]),
  ])('%s turns a failure into its status, logged', async (_name, service, call) => {
    service().mockResolvedValue({
      ok: false,
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: 'Could not load this part of the dashboard. Please try again.',
    });

    const failure = await call().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(HttpException);
    expect((failure as HttpException).getStatus()).toBe(503);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
