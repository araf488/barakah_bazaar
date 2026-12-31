import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { WishlistController } from './wishlist.controller';
import { WishlistService } from './wishlist.service';

const customer: AuthenticatedUser = {
  userId: 'sub-1',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.CUSTOMER,
};

describe('WishlistController', () => {
  let wishlist: Record<'list' | 'isSaved' | 'save' | 'remove', jest.Mock>;
  let logger: jest.Mocked<PinoLogger>;
  let controller: WishlistController;

  beforeEach(() => {
    wishlist = {
      list: jest.fn().mockResolvedValue({ ok: true, data: { items: [] } }),
      isSaved: jest.fn().mockResolvedValue({ ok: true, data: { saved: false } }),
      save: jest.fn().mockResolvedValue({ ok: true, data: { saved: true } }),
      remove: jest.fn().mockResolvedValue({ ok: true, data: { saved: false } }),
    };
    logger = createMockLogger();
    controller = new WishlistController(wishlist as unknown as WishlistService, logger);
  });

  it('answers with the caller’s list', async () => {
    await expect(controller.list(customer)).resolves.toEqual({ items: [] });
    expect(wishlist.list).toHaveBeenCalledWith(customer);
  });

  it.each([
    ['isSaved' as const, { saved: false }],
    ['save' as const, { saved: true }],
    ['remove' as const, { saved: false }],
  ])('%s passes on the caller and the product', async (method, answer) => {
    await expect(controller[method](customer, 'dates')).resolves.toEqual(answer);
    expect(wishlist[method]).toHaveBeenCalledWith(customer, 'dates');
  });

  it('turns a refusal into its status and logs it', async () => {
    const refusal = { ok: false, status: HttpStatus.CONFLICT, message: 'Full.' };
    wishlist.save.mockResolvedValue(refusal);
    wishlist.list.mockResolvedValue({ ...refusal, status: HttpStatus.SERVICE_UNAVAILABLE });

    await expect(controller.save(customer, 'dates')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
    await expect(controller.list(customer)).rejects.toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
    });
    expect(logger.error).toHaveBeenCalledTimes(2);
  });
});
