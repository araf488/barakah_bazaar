import { HttpStatus } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../test/support/mocks';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import { CatalogService } from '../catalog/catalog.service';
import { WishlistRepository } from './wishlist.repository';
import { WishlistService } from './wishlist.service';

const customer: AuthenticatedUser = {
  userId: 'sub-1',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.CUSTOMER,
};
const UNAVAILABLE = {
  ok: false,
  status: HttpStatus.SERVICE_UNAVAILABLE,
  message: 'The service is temporarily unavailable. Please try again shortly.',
};
const SIGNED_OUT = { ok: false, status: HttpStatus.UNAUTHORIZED, message: 'Sign in again.' };

describe('WishlistService', () => {
  let repository: Record<'findProductId' | 'findProductIds' | 'add' | 'remove', jest.Mock>;
  let catalog: { listProductsByIds: jest.Mock };
  let authService: { resolveActiveUserId: jest.Mock };
  let logger: jest.Mocked<PinoLogger>;
  let service: WishlistService;

  beforeEach(() => {
    repository = {
      findProductId: jest.fn().mockResolvedValue('p-dates'),
      findProductIds: jest.fn().mockResolvedValue(['p-doi']),
      add: jest.fn().mockResolvedValue(true),
      remove: jest.fn().mockResolvedValue(true),
    };
    catalog = { listProductsByIds: jest.fn().mockResolvedValue({ ok: true, data: [] }) };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    logger = createMockLogger();
    service = new WishlistService(
      repository as unknown as WishlistRepository,
      catalog as unknown as CatalogService,
      authService as unknown as AuthService,
      logger,
    );
  });

  describe('list', () => {
    it('shows the caller’s own products as the catalog has them now', async () => {
      repository.findProductIds.mockResolvedValue(['p-dates', 'p-doi']);
      catalog.listProductsByIds.mockResolvedValue({ ok: true, data: [{ slug: 'dates' }] });

      await expect(service.list(customer)).resolves.toEqual({
        ok: true,
        data: { items: [{ slug: 'dates' }] },
      });
      expect(repository.findProductIds).toHaveBeenCalledWith('user-1');
      expect(catalog.listProductsByIds).toHaveBeenCalledWith(['p-dates', 'p-doi']);
    });

    it('answers 503 when the list or the catalog cannot be read', async () => {
      catalog.listProductsByIds.mockResolvedValue(UNAVAILABLE);
      await expect(service.list(customer)).resolves.toEqual(UNAVAILABLE);

      repository.findProductIds.mockResolvedValue(null);
      await expect(service.list(customer)).resolves.toEqual(UNAVAILABLE);
    });
  });

  describe('isSaved', () => {
    it.each([
      [['p-doi', 'p-dates'], true],
      [['p-doi'], false],
    ])('with %j saved answers %s', async (saved, answer) => {
      repository.findProductIds.mockResolvedValue(saved);

      await expect(service.isSaved(customer, 'dates')).resolves.toEqual({
        ok: true,
        data: { saved: answer },
      });
    });
  });

  describe('save', () => {
    it('saves the product for the caller', async () => {
      await expect(service.save(customer, 'dates')).resolves.toEqual({
        ok: true,
        data: { saved: true },
      });
      expect(repository.findProductId).toHaveBeenCalledWith('dates');
      expect(repository.add).toHaveBeenCalledWith('user-1', 'p-dates');
    });

    it('is a no-op for one already saved, even on a full list', async () => {
      repository.findProductIds.mockResolvedValue([...Array(99).fill('x'), 'p-dates']);

      await expect(service.save(customer, 'dates')).resolves.toEqual({
        ok: true,
        data: { saved: true },
      });
      expect(repository.add).not.toHaveBeenCalled();
    });

    it('refuses the 101st product', async () => {
      repository.findProductIds.mockResolvedValue(Array(100).fill('x'));

      await expect(service.save(customer, 'dates')).resolves.toEqual({
        ok: false,
        status: HttpStatus.CONFLICT,
        message: 'You can save at most 100 products. Remove one before saving another.',
      });
      expect(repository.add).not.toHaveBeenCalled();
    });

    it('answers 503 when it could not be written', async () => {
      repository.add.mockResolvedValue(false);
      await expect(service.save(customer, 'dates')).resolves.toEqual(UNAVAILABLE);
    });
  });

  describe('remove', () => {
    it('removes the caller’s own row', async () => {
      await expect(service.remove(customer, 'dates')).resolves.toEqual({
        ok: true,
        data: { saved: false },
      });
      expect(repository.remove).toHaveBeenCalledWith('user-1', 'p-dates');
    });

    it('answers 503 when it could not be written', async () => {
      repository.remove.mockResolvedValue(false);
      await expect(service.remove(customer, 'dates')).resolves.toEqual(UNAVAILABLE);
    });
  });

  describe.each(['isSaved', 'save', 'remove'] as const)('%s, for any product', (method) => {
    it('answers 404 for a product that does not exist', async () => {
      repository.findProductId.mockResolvedValue(undefined);

      await expect(service[method](customer, 'nope')).resolves.toEqual({
        ok: false,
        status: HttpStatus.NOT_FOUND,
        message: 'Product was not found.',
      });
    });

    it('answers 503 when the product cannot be looked up', async () => {
      repository.findProductId.mockResolvedValue(null);
      await expect(service[method](customer, 'dates')).resolves.toEqual(UNAVAILABLE);
    });
  });

  it.each([
    ['list', () => service.list(customer)],
    ['isSaved', () => service.isSaved(customer, 'dates')],
    ['save', () => service.save(customer, 'dates')],
    ['remove', () => service.remove(customer, 'dates')],
  ])('%s refuses a caller with no active account, and logs what breaks', async (_name, call) => {
    authService.resolveActiveUserId.mockResolvedValueOnce(SIGNED_OUT);
    await expect(call()).resolves.toEqual(SIGNED_OUT);

    authService.resolveActiveUserId.mockRejectedValueOnce(new Error('boom'));
    await expect(call()).resolves.toMatchObject({
      ok: false,
      status: HttpStatus.INTERNAL_SERVER_ERROR,
    });
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
