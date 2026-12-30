import { PinoLogger } from 'nestjs-pino';
import { ImageStorage, SignedUpload } from '../image-storage.port';
import { StorageConstants } from '../storage.constants';
import { encodeRfc3986, PresignRequest, presignS3Url } from './s3-presigner';

export interface R2Settings {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** The domain connected to the bucket. R2's own API address serves nothing publicly. */
  publicBaseUrl: string;
}

/** Where browsers send files for this account; the page's security policy has to allow it. */
export const r2UploadOrigin = (accountId: string): string =>
  `https://${accountId}.${StorageConstants.R2ApiDomain}`;

const encodePath = (objectPath: string): string =>
  objectPath.split('/').map(encodeRfc3986).join('/');

/** Product pictures in a Cloudflare R2 bucket. Signing is local; only a delete calls R2. */
export class R2ImageStorage extends ImageStorage {
  readonly isConfigured = true;

  constructor(
    private readonly settings: R2Settings,
    private readonly logger: PinoLogger,
  ) {
    super();
  }

  createSignedUploadUrl(objectPath: string, contentType: string): Promise<SignedUpload | null> {
    try {
      const signedUrl = this.sign(objectPath, {
        method: 'PUT',
        expiresInSeconds: StorageConstants.SignedUploadTtlSeconds,
        // Signed, so that an address given out for a picture cannot store a web page.
        headers: { 'content-type': contentType },
      });
      return Promise.resolve({
        signedUrl,
        expiresInSeconds: StorageConstants.SignedUploadTtlSeconds,
      });
    } catch (error) {
      this.logger.error(
        { err: error, objectPath },
        'Exception occurred in R2ImageStorage.createSignedUploadUrl',
      );
      return Promise.resolve(null);
    }
  }

  getPublicUrl(objectPath: string): string | null {
    try {
      // Joined as text: `new URL('//elsewhere.test', base)` would leave the shop's own domain.
      return `${new URL(this.settings.publicBaseUrl).origin}/${encodePath(objectPath)}`;
    } catch (error) {
      this.logger.error(
        { err: error, objectPath },
        'Exception occurred in R2ImageStorage.getPublicUrl',
      );
      return null;
    }
  }

  async deleteFile(objectPath: string): Promise<boolean> {
    try {
      const signedUrl = this.sign(objectPath, {
        method: 'DELETE',
        expiresInSeconds: StorageConstants.DeleteTtlSeconds,
      });
      const response = await fetch(signedUrl, {
        method: 'DELETE',
        signal: AbortSignal.timeout(StorageConstants.DeleteTimeoutMs),
      });

      // R2 answers 204 for a file that is not there as well, which is the outcome wanted.
      if (!response.ok) {
        this.logger.error({ objectPath, status: response.status }, 'R2 refused to delete a file');
      }
      return response.ok;
    } catch (error) {
      this.logger.error(
        { err: error, objectPath },
        'Exception occurred in R2ImageStorage.deleteFile',
      );
      return false;
    }
  }

  /** An address on R2's own API, good for one kind of request on one file. */
  private sign(
    objectPath: string,
    request: Pick<PresignRequest, 'method' | 'expiresInSeconds' | 'headers'>,
  ): string {
    const { accountId, bucket, accessKeyId, secretAccessKey } = this.settings;
    return presignS3Url({
      ...request,
      url: new URL(`${r2UploadOrigin(accountId)}/${bucket}/${encodePath(objectPath)}`),
      region: StorageConstants.R2Region,
      accessKeyId,
      secretAccessKey,
      now: new Date(),
    });
  }
}
