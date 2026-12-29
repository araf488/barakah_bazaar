import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { MetadataKeys } from '../../common/constants/app.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { SetBatchCostDto, SetReorderLevelDto, WriteOffBatchDto } from './dto/stock-correction.dto';
import { StockCorrectionController } from './stock-correction.controller';
import { StockCorrectionService } from './stock-correction.service';

const owner: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.SUPER_ADMIN,
};
type Caller = AuthenticatedUser | undefined;

describe('StockCorrectionController', () => {
  let service: Record<'writeOffBatch' | 'setBatchCost' | 'setReorderLevel', jest.Mock>;
  let logger: jest.Mocked<PinoLogger>;
  let controller: StockCorrectionController;

  const writeOff: WriteOffBatchDto = { reason: 'EXPIRY' };
  const cost: SetBatchCostDto = { unitCostPoysha: 50_000 };
  const level: SetReorderLevelDto = { reorderLevel: 3 };
  const routes: [keyof typeof service, unknown[], (user: Caller) => Promise<unknown>][] = [
    ['writeOffBatch', ['b-1', writeOff], (user) => controller.writeOff(user, 'b-1', writeOff)],
    ['setBatchCost', ['b-1', cost], (user) => controller.setCost(user, 'b-1', cost)],
    [
      'setReorderLevel',
      ['wh-1', 'var-1', level],
      (user) => controller.setLowLevel(user, 'wh-1', 'var-1', level),
    ],
  ];

  beforeEach(() => {
    const answer = () => jest.fn().mockResolvedValue({ ok: true, data: 'answer' });
    service = { writeOffBatch: answer(), setBatchCost: answer(), setReorderLevel: answer() };
    logger = createMockLogger();
    controller = new StockCorrectionController(
      service as unknown as StockCorrectionService,
      logger,
    );
  });

  it('lets warehouse staff correct stock, but only the owner a cost', () => {
    const roles = (target: object): unknown =>
      new Reflector().get(MetadataKeys.Roles, target as never);

    expect(roles(StockCorrectionController)).toEqual(['SUPER_ADMIN', 'WAREHOUSE']);
    expect(roles(StockCorrectionController.prototype.setCost)).toEqual(['SUPER_ADMIN']);
    expect(roles(StockCorrectionController.prototype.writeOff)).toBeUndefined();
    expect(roles(StockCorrectionController.prototype.setLowLevel)).toBeUndefined();
  });

  it.each(routes)(
    '%s: passes the request on and answers with the result',
    async (m, args, call) => {
      await expect(call(owner)).resolves.toBe('answer');
      expect(service[m]).toHaveBeenCalledWith(owner, ...args);
    },
  );

  it.each(routes)(
    '%s: turns a refusal into its HTTP error, and logs it',
    async (m, _args, call) => {
      service[m].mockResolvedValue({ ok: false, status: 404, message: 'Batch was not found.' });

      await expect(call(owner)).rejects.toMatchObject({
        status: 404,
        message: 'Batch was not found.',
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
    },
  );

  it.each(routes)('%s: refuses a request with no verified caller', async (m, _args, call) => {
    await expect(call(undefined)).rejects.toThrow(UnauthorizedException);
    expect(service[m]).not.toHaveBeenCalled();
  });

  describe('body validation', () => {
    const refused = async (type: new () => object, values: object): Promise<string[]> =>
      (await validate(plainToInstance(type, values))).map(({ property }) => property);

    it.each<[string, new () => object, object]>([
      ['a whole batch', WriteOffBatchDto, { reason: 'EXPIRY' }],
      ['part of a batch', WriteOffBatchDto, { reason: 'DAMAGE', quantity: 1, note: 'Wet' }],
      ['a level of zero, the alert turned off', SetReorderLevelDto, { reorderLevel: 0 }],
      ['no level, back to the default', SetReorderLevelDto, { reorderLevel: null }],
      ['a cost of zero, a free sample', SetBatchCostDto, { unitCostPoysha: 0 }],
      ['a cost no longer known', SetBatchCostDto, { unitCostPoysha: null }],
    ])('accepts %s', async (_label, type, values) => {
      await expect(refused(type, values)).resolves.toEqual([]);
    });

    it.each<[string, new () => object, object]>([
      ['reason', WriteOffBatchDto, {}],
      ['reason', WriteOffBatchDto, { reason: 'ADJUSTMENT' }],
      ['quantity', WriteOffBatchDto, { reason: 'EXPIRY', quantity: 0 }],
      ['quantity', WriteOffBatchDto, { reason: 'EXPIRY', quantity: 1.5 }],
      ['note', WriteOffBatchDto, { reason: 'EXPIRY', note: 'x'.repeat(501) }],
      ['reorderLevel', SetReorderLevelDto, {}],
      ['reorderLevel', SetReorderLevelDto, { reorderLevel: -1 }],
      ['reorderLevel', SetReorderLevelDto, { reorderLevel: 1_000_001 }],
      ['unitCostPoysha', SetBatchCostDto, {}],
      ['unitCostPoysha', SetBatchCostDto, { unitCostPoysha: -1 }],
      ['unitCostPoysha', SetBatchCostDto, { unitCostPoysha: 10.5 }],
      ['unitCostPoysha', SetBatchCostDto, { unitCostPoysha: 100_000_001 }],
    ])('refuses a bad %s', async (property, type, values) => {
      await expect(refused(type, values)).resolves.toEqual([property]);
    });
  });
});
