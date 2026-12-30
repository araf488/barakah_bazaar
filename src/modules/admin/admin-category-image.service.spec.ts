import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { ImageStorage } from '../../infra/storage/image-storage.port';
import { createMockLogger } from '../../../test/support/mocks';
import { AuthService } from '../auth/auth.service';
import { AdminCatalogRepository } from './admin-catalog.repository';
import { AdminCategoryImageService } from './admin-category-image.service';
import { ImageUploadUrlDto, RegisterUploadDto } from './dto/product-image.dto';
import { PictureFilesService } from './picture-files.service';

const actor: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'marketing@barakahbazaar.com.bd',
  role: UserRole.MARKETING,
};

const OLD = 'https://images.test/categories/cat-1/old.webp';
const NEW = 'https://images.test/categories/cat-1/new.webp';

const category = (imageUrl: string | null) => ({ id: 'cat-1', nameEn: 'Dates', imageUrl });
const upload = Object.assign(new ImageUploadUrlDto(), {
  fileName: 'dates.webp',
  contentType: 'image/webp',
});
const register = (objectPath = 'categories/cat-1/new.webp'): RegisterUploadDto =>
  Object.assign(new RegisterUploadDto(), { objectPath });

type AuditOf = (after: unknown) => Record<string, unknown>;

describe('AdminCategoryImageService', () => {
  let repository: Record<'findCategoryById' | 'updateCategory' | 'countOtherImageUses', jest.Mock>;
  let authService: { resolveActiveUserId: jest.Mock };
  let storage: Record<'createSignedUploadUrl' | 'getPublicUrl' | 'deleteFile', jest.Mock>;
  let logger: jest.Mocked<PinoLogger>;
  let service: AdminCategoryImageService;

  beforeEach(() => {
    repository = {
      findCategoryById: jest.fn().mockResolvedValue(category(OLD)),
      updateCategory: jest.fn((_id: string, data: { imageUrl: string | null }) =>
        Promise.resolve(category(data.imageUrl)),
      ),
      countOtherImageUses: jest.fn().mockResolvedValue(0),
    };
    authService = {
      resolveActiveUserId: jest.fn().mockResolvedValue({ ok: true, data: 'user-1' }),
    };
    storage = {
      createSignedUploadUrl: jest
        .fn()
        .mockResolvedValue({ signedUrl: 'https://upload.test', expiresInSeconds: 300 }),
      getPublicUrl: jest.fn((path: string) => `https://images.test/${path}`),
      deleteFile: jest.fn().mockResolvedValue(true),
    };
    logger = createMockLogger();
    service = new AdminCategoryImageService(
      repository as unknown as AdminCatalogRepository,
      authService as unknown as AuthService,
      new PictureFilesService(
        repository as unknown as AdminCatalogRepository,
        storage as unknown as ImageStorage,
        logger,
      ),
      logger,
    );
  });

  const calls = {
    createUploadUrl: () => service.createUploadUrl(actor, 'cat-1', upload),
    setImage: () => service.setImage(actor, 'cat-1', register()),
    removeImage: () => service.removeImage(actor, 'cat-1'),
  };
  const everyCall = Object.keys(calls) as (keyof typeof calls)[];

  describe.each(everyCall)('%s', (name) => {
    const untouched = () => {
      expect(storage.createSignedUploadUrl).not.toHaveBeenCalled();
      expect(storage.deleteFile).not.toHaveBeenCalled();
      expect(repository.updateCategory).not.toHaveBeenCalled();
    };

    it('refuses a caller whose account is no longer active', async () => {
      authService.resolveActiveUserId.mockResolvedValue({ ok: false, status: 401, message: 'no' });

      await expect(calls[name]()).resolves.toMatchObject({ ok: false, status: 401 });
      untouched();
    });

    it('answers 404 for no such category', async () => {
      repository.findCategoryById.mockResolvedValue(undefined);

      await expect(calls[name]()).resolves.toMatchObject({ ok: false, status: 404 });
      untouched();
    });

    it('answers 503 when the category could not be read', async () => {
      repository.findCategoryById.mockResolvedValue(null);

      await expect(calls[name]()).resolves.toMatchObject({ ok: false, status: 503 });
      untouched();
    });

    it('answers 500 and logs when something throws', async () => {
      repository.findCategoryById.mockRejectedValue(new Error('boom'));

      await expect(calls[name]()).resolves.toMatchObject({ ok: false, status: 500 });
      expect(logger.error).toHaveBeenCalledTimes(1);
      untouched();
    });
  });

  it("gives an address in the category's own folder", async () => {
    await expect(calls.createUploadUrl()).resolves.toMatchObject({
      ok: true,
      data: {
        signedUrl: 'https://upload.test',
        objectPath: expect.stringMatching(/^categories\/cat-1\/[0-9a-f-]{36}\.webp$/) as string,
      },
    });
  });

  describe('setImage', () => {
    it('deletes the old file, then shows the new one', async () => {
      await expect(calls.setImage()).resolves.toEqual({ ok: true, data: category(NEW) });

      expect(storage.deleteFile.mock.calls).toEqual([['categories/cat-1/old.webp']]);
      expect(repository.updateCategory).toHaveBeenCalledWith(
        'cat-1',
        { imageUrl: NEW },
        expect.any(Function),
      );
      expect(storage.deleteFile.mock.invocationCallOrder[0]).toBeLessThan(
        repository.updateCategory.mock.invocationCallOrder[0],
      );
    });

    it.each([
      ['no picture yet', null],
      ['a picture that ships with the shop', '/images/products/dates.webp'],
    ])('has no file to delete for a category with %s', async (_, imageUrl) => {
      repository.findCategoryById.mockResolvedValue(category(imageUrl));

      await expect(calls.setImage()).resolves.toMatchObject({ ok: true });

      expect(storage.deleteFile).not.toHaveBeenCalled();
      expect(repository.updateCategory).toHaveBeenCalledTimes(1);
    });

    it('changes nothing when the same upload is registered twice', async () => {
      repository.findCategoryById.mockResolvedValue(category(NEW));

      await expect(calls.setImage()).resolves.toEqual({ ok: true, data: category(NEW) });

      expect(storage.deleteFile).not.toHaveBeenCalled();
      expect(repository.updateCategory).not.toHaveBeenCalled();
    });

    it("refuses a file that is not this category's", async () => {
      await expect(
        service.setImage(actor, 'cat-1', register('categories/cat-2/new.webp')),
      ).resolves.toMatchObject({ ok: false, status: 400 });

      expect(storage.deleteFile).not.toHaveBeenCalled();
      expect(repository.updateCategory).not.toHaveBeenCalled();
    });
  });

  describe('removeImage', () => {
    it('deletes the file and leaves the category without a picture', async () => {
      await expect(calls.removeImage()).resolves.toEqual({ ok: true, data: category(null) });

      expect(storage.deleteFile).toHaveBeenCalledWith('categories/cat-1/old.webp');
      expect(repository.updateCategory.mock.calls[0][1]).toEqual({ imageUrl: null });
    });

    it('changes nothing for a category without a picture', async () => {
      repository.findCategoryById.mockResolvedValue(category(null));

      await expect(calls.removeImage()).resolves.toMatchObject({ ok: true });

      expect(repository.updateCategory).not.toHaveBeenCalled();
    });
  });

  it.each(['setImage', 'removeImage'] as const)(
    '%s keeps the picture when its file could not be deleted',
    async (name) => {
      storage.deleteFile.mockResolvedValue(false);

      await expect(calls[name]()).resolves.toMatchObject({ ok: false, status: 502 });

      expect(repository.updateCategory).not.toHaveBeenCalled();
    },
  );

  it.each([
    [null, 503],
    [undefined, 404],
  ])('answers for a change that came back as %s with %i', async (written, status) => {
    repository.updateCategory.mockResolvedValue(written);

    await expect(calls.removeImage()).resolves.toMatchObject({ ok: false, status });
  });

  it('records who changed the picture, from what to what', async () => {
    await calls.setImage();

    const auditOf = (repository.updateCategory.mock.calls[0] as unknown[])[2] as AuditOf;
    expect(auditOf(category(NEW))).toEqual({
      actorId: 'user-1',
      actorEmail: 'marketing@barakahbazaar.com.bd',
      actorRole: 'MARKETING',
      action: 'category.updated',
      entityType: 'Category',
      entityId: 'cat-1',
      before: category(OLD),
      after: category(NEW),
      requestId: null,
    });
  });
});
