import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { MetadataKeys } from '../../common/constants/app.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { StockQueryDto } from './dto/inventory.dto';
import {
  StockBatchQueryDto,
  StockHistoryQueryDto,
  StockVariantQueryDto,
} from './dto/stock-read.dto';
import { StockReadController } from './stock-read.controller';
import { StockReadService } from './stock-read.service';

const staff: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.WAREHOUSE,
};
const HUB_ID = '6a1f0c0e-3f0b-4c59-9d57-0d5a3b1c2e4f';

describe('StockReadController', () => {
  let service: Record<
    'listStock' | 'searchVariants' | 'getProduct' | 'listBatches' | 'listMovements',
    jest.Mock
  >;
  let logger: jest.Mocked<PinoLogger>;
  let controller: StockReadController;

  const query = new StockQueryDto();
  const batchQuery = new StockBatchQueryDto();
  const historyQuery = new StockHistoryQueryDto();
  const routes: [keyof typeof service, unknown[], () => Promise<unknown>][] = [
    ['listStock', [query], () => controller.list(query)],
    ['searchVariants', ['almond'], () => controller.variants({ search: 'almond' })],
    ['getProduct', ['p-1'], () => controller.product('p-1')],
    ['listBatches', [staff, 'p-1', batchQuery], () => controller.batches(staff, 'p-1', batchQuery)],
    ['listMovements', ['p-1', historyQuery], () => controller.movements('p-1', historyQuery)],
  ];

  beforeEach(() => {
    const answer = () => jest.fn().mockResolvedValue({ ok: true, data: 'answer' });
    service = {
      listStock: answer(),
      searchVariants: answer(),
      getProduct: answer(),
      listBatches: answer(),
      listMovements: answer(),
    };
    logger = createMockLogger();
    controller = new StockReadController(service as unknown as StockReadService, logger);
  });

  it('is for the owner and warehouse staff, every route', () => {
    const reflector = new Reflector();

    expect(reflector.get(MetadataKeys.Roles, StockReadController)).toEqual([
      'SUPER_ADMIN',
      'WAREHOUSE',
    ]);
    for (const route of ['list', 'variants', 'product', 'batches', 'movements'] as const) {
      expect(
        reflector.get(MetadataKeys.Roles, StockReadController.prototype[route]),
      ).toBeUndefined();
    }
  });

  it.each(routes)(
    '%s: passes the request on and answers with the result',
    async (m, args, call) => {
      await expect(call()).resolves.toBe('answer');
      expect(service[m]).toHaveBeenCalledWith(...args);
    },
  );

  it.each(routes)(
    '%s: turns a refusal into its HTTP error, and logs it',
    async (m, _args, call) => {
      service[m].mockResolvedValue({ ok: false, status: 404, message: 'Product was not found.' });

      await expect(call()).rejects.toMatchObject({
        status: 404,
        message: 'Product was not found.',
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
    },
  );

  it('refuses batches with no verified caller, who might be shown a cost', async () => {
    await expect(controller.batches(undefined, 'p-1', batchQuery)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(service.listBatches).not.toHaveBeenCalled();
  });

  describe('query validation', () => {
    const refused = async (type: new () => object, values: object): Promise<string[]> =>
      (await validate(plainToInstance(type, values))).map(({ property }) => property);

    it('accepts every filter together, as text from a URL', async () => {
      const parsed = plainToInstance(StockQueryDto, {
        warehouseId: HUB_ID,
        search: '  almond ',
        level: 'low',
        expiringWithinDays: '7',
      });

      await expect(validate(parsed)).resolves.toEqual([]);
      expect(parsed).toMatchObject({ search: 'almond', expiringWithinDays: 7 });
    });

    it.each([
      ['warehouseId', 'wh-1'],
      ['search', 'x'.repeat(81)],
      ['level', 'empty'],
      ['expiringWithinDays', 'soon'],
    ])('refuses a %s of %s', async (property, value) => {
      await expect(refused(StockQueryDto, { [property]: value })).resolves.toEqual([property]);
    });

    it('refuses filters the product routes do not know', async () => {
      await expect(refused(StockBatchQueryDto, { state: 'gone' })).resolves.toEqual(['state']);
      await expect(refused(StockHistoryQueryDto, { variantId: 'x' })).resolves.toEqual([
        'variantId',
      ]);
      await expect(refused(StockVariantQueryDto, { search: 'x'.repeat(81) })).resolves.toEqual([
        'search',
      ]);
    });
  });
});
