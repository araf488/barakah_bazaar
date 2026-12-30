import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ErrorMessages } from '../../common/constants/error-messages.constants';
import { ServiceResponse, serviceFail, serviceOk } from '../../common/types/service-response';
import { ImageStorage } from '../../infra/storage/image-storage.port';
import { AdminMessages } from './admin.constants';
import { AdminCatalogRepository } from './admin-catalog.repository';
import { ImageUploadUrlResponseDto } from './dto/product-image.dto';

const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** One file name and nothing else, so that a path cannot climb out of its owner's folder. */
const FILE_NAME = /^[\w-]+\.\w+$/;

/** What a picture belongs to. Its files live in a folder of their own, which scopes access. */
export interface PictureOwner {
  readonly kind: 'products' | 'categories';
  readonly id: string;
}

const folderOf = ({ kind, id }: PictureOwner): string => `${kind}/${id}/`;

/**
 * The files behind the shop's pictures, whatever they are pictures of: an address to upload to,
 * the public address afterwards, and deleting the file when the picture goes.
 */
@Injectable()
export class PictureFilesService {
  constructor(
    private readonly repository: AdminCatalogRepository,
    private readonly storage: ImageStorage,
    @InjectPinoLogger(PictureFilesService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * An address for one upload. The name is generated, not taken from the upload: a caller-chosen
   * filename is a path-traversal and collision vector, and nothing downstream needs the original.
   */
  async createUploadUrl(
    owner: PictureOwner,
    contentType: string,
  ): Promise<ServiceResponse<ImageUploadUrlResponseDto>> {
    try {
      const objectPath = `${folderOf(owner)}${randomUUID()}.${EXTENSIONS[contentType]}`;
      const signed = await this.storage.createSignedUploadUrl(objectPath, contentType);
      return signed
        ? serviceOk({ ...signed, objectPath })
        : serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.StorageUnavailable);
    } catch (error) {
      this.logger.error(
        { err: error, owner },
        'Exception occurred in PictureFilesService.createUploadUrl',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * The public address of an uploaded file. Confining the path to the owner's folder is what
   * stops one product or category registering another's file, or anything else in the bucket.
   */
  publicUrlOf(owner: PictureOwner, objectPath: string): ServiceResponse<string> {
    try {
      const folder = folderOf(owner);
      if (!objectPath.startsWith(folder) || !FILE_NAME.test(objectPath.slice(folder.length))) {
        return serviceFail(HttpStatus.BAD_REQUEST, AdminMessages.ImageUrlNotOurs);
      }

      const url = this.storage.getPublicUrl(objectPath);
      return url
        ? serviceOk(url)
        : serviceFail(HttpStatus.SERVICE_UNAVAILABLE, AdminMessages.StorageUnavailable);
    } catch (error) {
      this.logger.error(
        { err: error, owner },
        'Exception occurred in PictureFilesService.publicUrlOf',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }

  /**
   * Deletes the file behind a picture, unless it is not ours to delete: a picture that ships with
   * the shop, one kept by an earlier provider, or a file something else still shows.
   *
   * @param rowId The row that shows it, a product picture or a category, which does not count as
   * another use.
   */
  async deleteFile(
    owner: PictureOwner,
    url: string,
    rowId: string,
  ): Promise<ServiceResponse<void>> {
    try {
      const objectPath = `${folderOf(owner)}${url.slice(url.lastIndexOf('/') + 1)}`;
      if (this.storage.getPublicUrl(objectPath) !== url) {
        return serviceOk<void>(undefined);
      }

      const otherUses = await this.repository.countOtherImageUses(url, rowId);
      if (otherUses === null) {
        return serviceFail(HttpStatus.SERVICE_UNAVAILABLE, ErrorMessages.ServiceUnavailable);
      }

      if (otherUses > 0 || (await this.storage.deleteFile(objectPath))) {
        return serviceOk<void>(undefined);
      }
      return serviceFail(HttpStatus.BAD_GATEWAY, AdminMessages.ImageFileNotDeleted);
    } catch (error) {
      this.logger.error(
        { err: error, owner },
        'Exception occurred in PictureFilesService.deleteFile',
      );
      return serviceFail(HttpStatus.INTERNAL_SERVER_ERROR, ErrorMessages.UnexpectedError);
    }
  }
}
