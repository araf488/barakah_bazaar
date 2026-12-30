import { createClient } from '@supabase/supabase-js';
import { PinoLogger } from 'nestjs-pino';
import { ImageStorage, SignedUpload } from '../image-storage.port';
import { StorageConstants } from '../storage.constants';

/**
 * Product pictures in Supabase Storage.
 *
 * Holds the **service_role** key, which bypasses Row Level Security: it must never reach the
 * storefront, the staff portal or the mobile app. Supabase issues no identity this API trusts;
 * accounts, roles and sessions all live in Postgres and are decided here.
 */
export class SupabaseImageStorage extends ImageStorage {
  readonly isConfigured = true;
  private readonly client: ReturnType<typeof createClient>;

  constructor(
    url: string,
    serviceRoleKey: string,
    private readonly logger: PinoLogger,
  ) {
    super();
    this.client = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  async createSignedUploadUrl(objectPath: string): Promise<SignedUpload | null> {
    try {
      const { data, error } = await this.client.storage
        .from(StorageConstants.SupabaseProductImagesBucket)
        .createSignedUploadUrl(objectPath);

      if (error || !data) {
        this.logger.error({ err: error, objectPath }, 'Failed to sign a Storage upload');
        return null;
      }

      return {
        signedUrl: data.signedUrl,
        expiresInSeconds: StorageConstants.SignedUploadTtlSeconds,
      };
    } catch (error) {
      this.logger.error(
        { err: error, objectPath },
        'Exception occurred in SupabaseImageStorage.createSignedUploadUrl',
      );
      return null;
    }
  }

  getPublicUrl(objectPath: string): string | null {
    try {
      return this.client.storage
        .from(StorageConstants.SupabaseProductImagesBucket)
        .getPublicUrl(objectPath).data.publicUrl;
    } catch (error) {
      this.logger.error(
        { err: error, objectPath },
        'Exception occurred in SupabaseImageStorage.getPublicUrl',
      );
      return null;
    }
  }

  async deleteFile(objectPath: string): Promise<boolean> {
    try {
      const { error } = await this.client.storage
        .from(StorageConstants.SupabaseProductImagesBucket)
        .remove([objectPath]);

      if (error) {
        this.logger.error({ err: error, objectPath }, 'Storage refused to delete a file');
        return false;
      }
      return true;
    } catch (error) {
      this.logger.error(
        { err: error, objectPath },
        'Exception occurred in SupabaseImageStorage.deleteFile',
      );
      return false;
    }
  }
}
