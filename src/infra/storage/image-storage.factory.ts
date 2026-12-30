import { PinoLogger } from 'nestjs-pino';
import { AppConfigService } from '../../config';
import { NoopImageStorage } from './adapters/noop-image.storage';
import { R2ImageStorage, R2Settings, r2UploadOrigin } from './adapters/r2-image.storage';
import { SupabaseImageStorage } from './adapters/supabase-image.storage';
import { ImageStorage } from './image-storage.port';

/** Every R2 setting, or undefined while one is missing. */
const r2SettingsFrom = (config: AppConfigService): R2Settings | undefined => {
  const accountId = config.get('R2_ACCOUNT_ID', { infer: true });
  const bucket = config.get('R2_BUCKET', { infer: true });
  const accessKeyId = config.get('R2_ACCESS_KEY_ID', { infer: true });
  const secretAccessKey = config.get('R2_SECRET_ACCESS_KEY', { infer: true });
  const publicBaseUrl = config.get('R2_PUBLIC_BASE_URL', { infer: true });

  return accountId && bucket && accessKeyId && secretAccessKey && publicBaseUrl
    ? { accountId, bucket, accessKeyId, secretAccessKey, publicBaseUrl }
    : undefined;
};

const r2StorageFrom = (config: AppConfigService, logger: PinoLogger): ImageStorage | undefined => {
  const settings = r2SettingsFrom(config);
  return settings && new R2ImageStorage(settings, logger);
};

const supabaseStorageFrom = (
  config: AppConfigService,
  logger: PinoLogger,
): ImageStorage | undefined => {
  const url = config.get('SUPABASE_URL', { infer: true });
  const key = config.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true });
  return url && key ? new SupabaseImageStorage(url, key, logger) : undefined;
};

/**
 * Chooses the adapter from `STORAGE_PROVIDER`.
 *
 * A provider without its settings falls back to noop: uploads are then refused, and health says
 * `disabled`. Only a developer's machine gets that far, since a deployed environment refuses to
 * start that way (see `env.schema.ts`).
 */
export const createImageStorage = (config: AppConfigService, logger: PinoLogger): ImageStorage => {
  const provider = config.get('STORAGE_PROVIDER', { infer: true });
  if (provider === 'noop') {
    return new NoopImageStorage();
  }

  const build = provider === 'r2' ? r2StorageFrom : supabaseStorageFrom;
  const storage = build(config, logger);
  if (!storage) {
    logger.warn({ provider }, 'STORAGE_PROVIDER is missing its settings; uploads are unavailable');
    return new NoopImageStorage();
  }
  return storage;
};

/** Where the staff portal sends files, for its security policy. Absent without storage. */
export const uploadOriginFrom = (config: AppConfigService): string | undefined => {
  switch (config.get('STORAGE_PROVIDER', { infer: true })) {
    case 'r2': {
      const accountId = config.get('R2_ACCOUNT_ID', { infer: true });
      return accountId && r2UploadOrigin(accountId);
    }
    case 'supabase':
      return config.get('SUPABASE_URL', { infer: true });
    default:
      return undefined;
  }
};
