import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  ErrorMessageTemplates,
  ErrorMessages,
  formatMessage,
} from '../../common/constants/error-messages.constants';
import { AuthenticatedUser } from '../../common/types/authenticated-user';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { ProductImage } from '../../infra/prisma/prisma-client';
import { AuthService } from '../auth/auth.service';
import {
  AdminAuditActions,
  AdminAuditEntities,
  AdminConstants,
  AdminMessages,
} from './admin.constants';
import { AdminCatalogRepository, ImageResult } from './admin-catalog.repository';
import { AuditLogWriteData } from './audit-log.repository';
import {
  AddProductImageDto,
  ImageUploadUrlDto,
  ImageUploadUrlResponseDto,
  ProductImageDto,
  UpdateProductImageDto,
} from './dto/product-image.dto';
import { PictureFilesService, PictureOwner } from './picture-files.service';

const ownerOf = (id: string): PictureOwner => ({ kind: 'products', id });

/**
 * Product images.
 *
 * Files never stream through this API: staff ask for a signed URL and PUT straight to
 * storage, then register the result. That keeps a 5 MB upload off this process
 * entirely.
 *
 * The client supplies an OBJECT PATH, never a URL. A caller-supplied URL could point
 * anywhere, which would turn a product image into an arbitrary-content embed on the
 * storefront; the path is additionally required to sit under the product's own prefix, so
 * one product cannot register another's file.
 */
@Injectable()
export class AdminImageService {
  constructor(
    private readonly repository: AdminCatalogRepository,
    private readonly authService: AuthService,
    private readonly files: PictureFilesService,
    @InjectPinoLogger(AdminImageService.name) private readonly logger: PinoLogger,
  ) {}

  async createUploadUrl(
    user: AuthenticatedUser,
    productId: string,
    dto: ImageUploadUrlDto,
  ): Promise<ServiceResponse<ImageUploadUrlResponseDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const product = await this.repository.findProductById(productId);
      if (!product) {
        return AdminImageService.missing(product, AdminConstants.ProductResourceName);
      }

      return await this.files.createUploadUrl(ownerOf(productId), dto.contentType);
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in AdminImageService.createUploadUrl',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async addImage(
    user: AuthenticatedUser,
    productId: string,
    dto: AddProductImageDto,
  ): Promise<ServiceResponse<ProductImageDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const product = await this.repository.findProductById(productId);
      if (!product) {
        return AdminImageService.missing(product, AdminConstants.ProductResourceName);
      }

      const url = this.files.publicUrlOf(ownerOf(productId), dto.objectPath);
      if (!url.ok) {
        return url;
      }

      const count = await this.repository.countImages(productId);
      if (count === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      if (count >= AdminConstants.MaxImagesPerProduct) {
        return serviceFail(
          HttpStatus.CONFLICT,
          formatMessage(
            AdminMessages.ImageLimitReachedTemplate,
            String(AdminConstants.MaxImagesPerProduct),
          ),
        );
      }

      const created = await this.repository.addImage(
        productId,
        { url: url.data, altText: dto.altText ?? null, makePrimary: dto.isPrimary === true },
        (image) =>
          AdminImageService.auditRow(owner.data, user, {
            action: AdminAuditActions.ImageAdded,
            entityId: image.id,
            after: image,
          }),
      );

      return AdminImageService.written(created);
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in AdminImageService.addImage',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async listImages(
    user: AuthenticatedUser,
    productId: string,
  ): Promise<ServiceResponse<ProductImageDto[]>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const images = await this.repository.listImages(productId);

      if (images === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      return serviceOk(images.map((image) => AdminImageService.toDto(image)));
    } catch (error) {
      this.logger.error(
        { err: error, productId },
        'Exception occurred in AdminImageService.listImages',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  async updateImage(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateProductImageDto,
  ): Promise<ServiceResponse<ProductImageDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const existing = await this.repository.findImageById(id);
      if (!existing) {
        return AdminImageService.missing(existing, AdminConstants.ImageResourceName);
      }

      const updated = await this.repository.updateImage(
        id,
        {
          ...(dto.altText === undefined ? {} : { altText: dto.altText }),
          ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
        },
        (image) =>
          AdminImageService.auditRow(owner.data, user, {
            action: AdminAuditActions.ImageUpdated,
            entityId: image.id,
            before: existing,
            after: image,
          }),
      );

      return AdminImageService.written(updated);
    } catch (error) {
      this.logger.error(
        { err: error, imageId: id },
        'Exception occurred in AdminImageService.updateImage',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /** Promotes one image to the product tile, clearing the previous primary. */
  async setPrimary(user: AuthenticatedUser, id: string): Promise<ServiceResponse<ProductImageDto>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const existing = await this.repository.findImageById(id);
      if (!existing) {
        return AdminImageService.missing(existing, AdminConstants.ImageResourceName);
      }

      const promoted = await this.repository.promoteImage(existing, (image) =>
        AdminImageService.auditRow(owner.data, user, {
          action: AdminAuditActions.ImageUpdated,
          entityId: image.id,
          before: existing,
          after: image,
        }),
      );

      return AdminImageService.written(promoted);
    } catch (error) {
      this.logger.error(
        { err: error, imageId: id },
        'Exception occurred in AdminImageService.setPrimary',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Deletes the picture and its file. The file goes first: were the row to go first and storage
   * then fail, nothing would be left to try again from, and a picture taken down for a reason
   * would stay readable at its address. Both halves can be repeated safely.
   */
  async removeImage(user: AuthenticatedUser, id: string): Promise<ServiceResponse<void>> {
    try {
      const owner = await this.authService.resolveActiveUserId(user);
      if (!owner.ok) {
        return owner;
      }

      const existing = await this.repository.findImageById(id);
      if (!existing) {
        return AdminImageService.missing(existing, AdminConstants.ImageResourceName);
      }

      const fileGone = await this.files.deleteFile(ownerOf(existing.productId), existing.url, id);
      if (!fileGone.ok) {
        return fileGone;
      }

      const deleted = await this.repository.deleteImage(id, (image) =>
        AdminImageService.auditRow(owner.data, user, {
          action: AdminAuditActions.ImageRemoved,
          entityId: image.id,
          before: image,
        }),
      );

      if (deleted === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.AuditTrailUnavailable);
      }

      if (deleted === undefined) {
        return AdminImageService.missing(deleted, AdminConstants.ImageResourceName);
      }

      return serviceOk<void>(undefined);
    } catch (error) {
      this.logger.error(
        { err: error, imageId: id },
        'Exception occurred in AdminImageService.removeImage',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private static toDto(image: ProductImage): ProductImageDto {
    return {
      id: image.id,
      url: image.url,
      altText: image.altText,
      sortOrder: image.sortOrder,
      isPrimary: image.isPrimary,
      createdAt: image.createdAt,
    };
  }

  private static auditRow(
    actorId: string,
    user: AuthenticatedUser,
    entry: { action: string; entityId: string; before?: unknown; after?: unknown },
  ): AuditLogWriteData {
    return {
      actorId,
      actorEmail: user.email ?? null,
      actorRole: user.role,
      action: entry.action,
      entityType: AdminAuditEntities.ProductImage,
      entityId: entry.entityId,
      before: AdminImageService.toJson(entry.before),
      after: AdminImageService.toJson(entry.after),
      requestId: null,
    };
  }

  private static toJson(value: unknown): AuditLogWriteData['before'] {
    if (value === undefined || value === null) {
      return undefined;
    }

    return JSON.parse(JSON.stringify(value)) as AuditLogWriteData['before'];
  }

  private static written(result: ImageResult): ServiceResponse<ProductImageDto> {
    if (result === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.AuditTrailUnavailable);
    }

    if (result === undefined) {
      return serviceFail(
        HttpStatus.NOT_FOUND,
        formatMessage(ErrorMessageTemplates.NotFound, AdminConstants.ImageResourceName),
      );
    }

    return serviceOk(AdminImageService.toDto(result));
  }

  private static missing<T>(result: null | undefined, resource: string): ServiceResponse<T> {
    if (result === null) {
      return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
    }

    return serviceFail(
      HttpStatus.NOT_FOUND,
      formatMessage(ErrorMessageTemplates.NotFound, resource),
    );
  }
}
