import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { Category } from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import {
  AdminAuditActions,
  AdminAuditEntities,
  AdminConstants,
  AdminMessages,
} from './admin.constants';
import { AdminCatalogRepository, CategoryResult } from './admin-catalog.repository';
import { AuditLogWriteData } from './audit-log.repository';
import {
  ImageUploadUrlDto,
  ImageUploadUrlResponseDto,
  RegisterUploadDto,
} from './dto/product-image.dto';
import { PictureFilesService, PictureOwner } from './picture-files.service';

interface Found {
  readonly actorId: string;
  readonly category: Category;
}

const ownerOf = (id: string): PictureOwner => ({ kind: 'categories', id });

/**
 * A category's one picture, uploaded the same way as a product's: staff ask for an address, the
 * browser sends the file to storage, and the result is registered here.
 */
@Injectable()
export class AdminCategoryImageService {
  constructor(
    private readonly repository: AdminCatalogRepository,
    private readonly authService: AuthService,
    private readonly files: PictureFilesService,
    @InjectPinoLogger(AdminCategoryImageService.name) private readonly logger: PinoLogger,
  ) {}

  async createUploadUrl(
    user: AuthenticatedUser,
    id: string,
    dto: ImageUploadUrlDto,
  ): Promise<ServiceResponse<ImageUploadUrlResponseDto>> {
    try {
      const found = await this.find(user, id);
      return found.ok ? await this.files.createUploadUrl(ownerOf(id), dto.contentType) : found;
    } catch (error) {
      this.logger.error(
        { err: error, categoryId: id },
        'Exception occurred in AdminCategoryImageService.createUploadUrl',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Shows an uploaded file as the category's picture, in place of the one before it. */
  async setImage(
    user: AuthenticatedUser,
    id: string,
    dto: RegisterUploadDto,
  ): Promise<ServiceResponse<Category>> {
    try {
      const found = await this.find(user, id);
      if (!found.ok) {
        return found;
      }

      const url = this.files.publicUrlOf(ownerOf(id), dto.objectPath);
      return url.ok ? await this.replace(user, found.data, url.data) : url;
    } catch (error) {
      this.logger.error(
        { err: error, categoryId: id },
        'Exception occurred in AdminCategoryImageService.setImage',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async removeImage(user: AuthenticatedUser, id: string): Promise<ServiceResponse<Category>> {
    try {
      const found = await this.find(user, id);
      return found.ok ? await this.replace(user, found.data, null) : found;
    } catch (error) {
      this.logger.error(
        { err: error, categoryId: id },
        'Exception occurred in AdminCategoryImageService.removeImage',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async find(user: AuthenticatedUser, id: string): Promise<ServiceResponse<Found>> {
    const actor = await this.authService.resolveActiveUserId(user);
    if (!actor.ok) {
      return actor;
    }

    const category = await this.repository.findCategoryById(id);
    return category
      ? serviceOk({ actorId: actor.data, category })
      : AdminCategoryImageService.missing(category);
  }

  /**
   * The old file goes before the row changes, as for a product's picture: a file that could not
   * be deleted leaves the category as it was, so the same step can be tried again.
   */
  private async replace(
    user: AuthenticatedUser,
    { actorId, category }: Found,
    imageUrl: string | null,
  ): Promise<ServiceResponse<Category>> {
    // Registering the same upload twice must not delete the file it has just been given.
    if (category.imageUrl === imageUrl) {
      return serviceOk(category);
    }

    if (category.imageUrl !== null) {
      const gone = await this.files.deleteFile(
        ownerOf(category.id),
        category.imageUrl,
        category.id,
      );
      if (!gone.ok) {
        return gone;
      }
    }

    const updated = await this.repository.updateCategory(category.id, { imageUrl }, (after) =>
      AdminCategoryImageService.auditRow(actorId, user, category, after),
    );
    if (updated === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.AuditTrailUnavailable);
    }
    return updated ? serviceOk(updated) : AdminCategoryImageService.missing(updated);
  }

  private static auditRow(
    actorId: string,
    user: AuthenticatedUser,
    before: Category,
    after: Category,
  ): AuditLogWriteData {
    return {
      actorId,
      actorEmail: user.email ?? null,
      actorRole: user.role,
      action: AdminAuditActions.CategoryUpdated,
      entityType: AdminAuditEntities.Category,
      entityId: after.id,
      before: AdminCategoryImageService.toJson(before),
      after: AdminCategoryImageService.toJson(after),
      requestId: null,
    };
  }

  private static toJson(value: Category): AuditLogWriteData['before'] {
    return JSON.parse(JSON.stringify(value)) as AuditLogWriteData['before'];
  }

  private static missing<T>(result: Exclude<CategoryResult, Category>): ServiceResponse<T> {
    return result === null
      ? serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable)
      : serviceFail(
          HttpStatus.NOT_FOUND,
          formatMessage(ErrorMessageTemplates.NotFound, AdminConstants.CategoryResourceName),
        );
  }
}
