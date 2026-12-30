import { PinoLogger } from 'nestjs-pino';
import { ImageStorage } from '../../infra/storage/image-storage.port';
import { createMockLogger } from '../../../test/support/mocks';
import { AdminCatalogRepository } from './admin-catalog.repository';
import { PictureFilesService, PictureOwner } from './picture-files.service';

const product: PictureOwner = { kind: 'products', id: 'prod-1' };
const category: PictureOwner = { kind: 'categories', id: 'cat-1' };

describe('PictureFilesService', () => {
  let repository: { countOtherImageUses: jest.Mock };
  let storage: Record<'createSignedUploadUrl' | 'getPublicUrl' | 'deleteFile', jest.Mock>;
  let logger: jest.Mocked<PinoLogger>;
  let files: PictureFilesService;

  beforeEach(() => {
    repository = { countOtherImageUses: jest.fn().mockResolvedValue(0) };
    storage = {
      createSignedUploadUrl: jest
        .fn()
        .mockResolvedValue({ signedUrl: 'https://upload.test', expiresInSeconds: 300 }),
      getPublicUrl: jest.fn((path: string) => `https://images.test/${path}`),
      deleteFile: jest.fn().mockResolvedValue(true),
    };
    logger = createMockLogger();
    files = new PictureFilesService(
      repository as unknown as AdminCatalogRepository,
      storage as unknown as ImageStorage,
      logger,
    );
  });

  describe('createUploadUrl', () => {
    it.each([
      [product, 'image/jpeg', /^products\/prod-1\/[0-9a-f-]{36}\.jpg$/],
      [product, 'image/png', /^products\/prod-1\/[0-9a-f-]{36}\.png$/],
      [category, 'image/webp', /^categories\/cat-1\/[0-9a-f-]{36}\.webp$/],
    ])('gives %j a new file for %s in its own folder', async (owner, contentType, path) => {
      const result = await files.createUploadUrl(owner, contentType);

      expect(result).toEqual({
        ok: true,
        data: {
          signedUrl: 'https://upload.test',
          expiresInSeconds: 300,
          objectPath: expect.stringMatching(path) as string,
        },
      });
      expect(storage.createSignedUploadUrl).toHaveBeenCalledWith(
        expect.stringMatching(path),
        contentType,
      );
    });

    it('answers 503 while storage is switched off', async () => {
      storage.createSignedUploadUrl.mockResolvedValue(null);

      await expect(files.createUploadUrl(category, 'image/webp')).resolves.toEqual({
        ok: false,
        status: 503,
        message: 'Image uploads are not available right now.',
      });
    });

    it('answers 500 and logs when storage throws', async () => {
      storage.createSignedUploadUrl.mockRejectedValue(new Error('boom'));

      await expect(files.createUploadUrl(category, 'image/webp')).resolves.toMatchObject({
        ok: false,
        status: 500,
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('publicUrlOf', () => {
    it("gives the public address of a file in the owner's folder", () => {
      expect(files.publicUrlOf(category, 'categories/cat-1/a-1.webp')).toEqual({
        ok: true,
        data: 'https://images.test/categories/cat-1/a-1.webp',
      });
    });

    it.each([
      'categories/cat-2/a.webp',
      'products/cat-1/a.webp',
      'a.webp',
      'categories/cat-1/',
      'categories/cat-1/../cat-2/a.webp',
      'categories/cat-1/deeper/a.webp',
      'categories/cat-1/a.webp?x=1',
      'categories/cat-1/..',
    ])('refuses %s', (path) => {
      expect(files.publicUrlOf(category, path)).toMatchObject({ ok: false, status: 400 });
      expect(storage.getPublicUrl).not.toHaveBeenCalled();
    });

    it('answers 503 while storage is switched off', () => {
      storage.getPublicUrl.mockReturnValue(null);

      expect(files.publicUrlOf(category, 'categories/cat-1/a.webp')).toMatchObject({
        ok: false,
        status: 503,
      });
    });

    it('answers 500 and logs when storage throws', () => {
      storage.getPublicUrl.mockImplementation(() => {
        throw new Error('boom');
      });

      expect(files.publicUrlOf(category, 'categories/cat-1/a.webp')).toMatchObject({
        ok: false,
        status: 500,
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });

  describe('deleteFile', () => {
    const URL = 'https://images.test/categories/cat-1/a.webp';

    it('deletes the file, asking who else shows it without the row itself', async () => {
      await expect(files.deleteFile(category, URL, 'cat-1')).resolves.toEqual({
        ok: true,
        data: undefined,
      });

      expect(repository.countOtherImageUses).toHaveBeenCalledWith(URL, 'cat-1');
      expect(storage.deleteFile).toHaveBeenCalledWith('categories/cat-1/a.webp');
    });

    it.each([
      '/images/products/dates.webp',
      'https://elsewhere.test/categories/cat-1/a.webp',
      'https://images.test/categories/cat-2/a.webp',
      'https://images.test/products/cat-1/a.webp',
    ])('leaves %s alone, as it is not this category’s file', async (url) => {
      await expect(files.deleteFile(category, url, 'cat-1')).resolves.toMatchObject({ ok: true });

      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('keeps a file that something else shows', async () => {
      repository.countOtherImageUses.mockResolvedValue(1);

      await expect(files.deleteFile(category, URL, 'cat-1')).resolves.toMatchObject({ ok: true });

      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('answers 503 when it cannot tell whether the file is still used', async () => {
      repository.countOtherImageUses.mockResolvedValue(null);

      await expect(files.deleteFile(category, URL, 'cat-1')).resolves.toMatchObject({
        ok: false,
        status: 503,
      });
      expect(storage.deleteFile).not.toHaveBeenCalled();
    });

    it('answers 502 when storage did not delete it', async () => {
      storage.deleteFile.mockResolvedValue(false);

      await expect(files.deleteFile(category, URL, 'cat-1')).resolves.toEqual({
        ok: false,
        status: 502,
        message:
          'The picture file could not be deleted, so the picture is still in the shop. Please try again.',
      });
    });

    it('answers 500 and logs when storage throws', async () => {
      storage.deleteFile.mockRejectedValue(new Error('boom'));

      await expect(files.deleteFile(category, URL, 'cat-1')).resolves.toMatchObject({
        ok: false,
        status: 500,
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });
});
