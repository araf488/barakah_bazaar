import { HttpException, UnauthorizedException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { UserRole } from '../../infra/prisma/prisma-client';
import { createMockLogger } from '../../../test/support/mocks';
import { AdminCategoryImageController } from './admin-category-image.controller';
import { AdminCategoryImageService } from './admin-category-image.service';
import { ImageUploadUrlDto, RegisterUploadDto } from './dto/product-image.dto';

const staff: AuthenticatedUser = {
  userId: '11111111-1111-1111-1111-111111111111',
  sessionId: 'session-1',
  email: 'test@example.com',
  role: UserRole.MARKETING,
};
const upload = Object.assign(new ImageUploadUrlDto(), {
  fileName: 'dates.webp',
  contentType: 'image/webp',
});
const register = Object.assign(new RegisterUploadDto(), {
  objectPath: 'categories/cat-1/new.webp',
});

describe('AdminCategoryImageController', () => {
  let service: Record<'createUploadUrl' | 'setImage' | 'removeImage', jest.Mock>;
  let logger: jest.Mocked<PinoLogger>;
  let controller: AdminCategoryImageController;

  beforeEach(() => {
    service = { createUploadUrl: jest.fn(), setImage: jest.fn(), removeImage: jest.fn() };
    logger = createMockLogger();
    controller = new AdminCategoryImageController(
      service as unknown as AdminCategoryImageService,
      logger,
    );
  });

  type Caller = AuthenticatedUser | undefined;
  const routes = [
    [
      'createUploadUrl' as const,
      (user: Caller) => controller.createUploadUrl(user, 'cat-1', upload),
      [staff, 'cat-1', upload],
    ],
    [
      'setImage' as const,
      (user: Caller) => controller.setImage(user, 'cat-1', register),
      [staff, 'cat-1', register],
    ],
    [
      'removeImage' as const,
      (user: Caller) => controller.removeImage(user, 'cat-1'),
      [staff, 'cat-1'],
    ],
  ] as const;

  describe.each(routes)('%s', (name, call, expected) => {
    it('passes the verified caller on and returns the result', async () => {
      service[name].mockResolvedValue({ ok: true, data: { id: 'cat-1' } });

      await expect(call(staff)).resolves.toEqual({ id: 'cat-1' });
      expect(service[name]).toHaveBeenCalledWith(...expected);
    });

    it('refuses with no verified caller', async () => {
      await expect(call(undefined)).rejects.toThrow(UnauthorizedException);
      expect(service[name]).not.toHaveBeenCalled();
    });

    it("answers with the service's status and message, and logs it", async () => {
      service[name].mockResolvedValue({ ok: false, status: 502, message: 'Try again.' });

      const failure = await call(staff).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(HttpException);
      expect((failure as HttpException).getStatus()).toBe(502);
      expect((failure as HttpException).message).toBe('Try again.');
      expect(logger.error).toHaveBeenCalledTimes(1);
    });
  });
});
