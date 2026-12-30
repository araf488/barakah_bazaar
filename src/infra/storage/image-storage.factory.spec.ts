import { PinoLogger } from 'nestjs-pino';
import { createMockConfig, createMockLogger } from '../../../test/support/mocks';
import { NoopImageStorage } from './adapters/noop-image.storage';
import { R2ImageStorage } from './adapters/r2-image.storage';
import { SupabaseImageStorage } from './adapters/supabase-image.storage';
import { createImageStorage, uploadOriginFrom } from './image-storage.factory';

const R2 = {
  STORAGE_PROVIDER: 'r2',
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_BUCKET: 'shop-pictures',
  R2_ACCESS_KEY_ID: 'key-id',
  R2_SECRET_ACCESS_KEY: 'key-value',
  R2_PUBLIC_BASE_URL: 'https://images.example.test',
} as const;
const SUPABASE = {
  STORAGE_PROVIDER: 'supabase',
  SUPABASE_URL: 'https://project.example.test',
  SUPABASE_SERVICE_ROLE_KEY: 'role-key',
} as const;

describe('createImageStorage', () => {
  let logger: jest.Mocked<PinoLogger>;

  beforeEach(() => {
    logger = createMockLogger();
  });

  it('binds noop, quietly, when storage is off, even with settings left behind', () => {
    const config = createMockConfig({ ...R2, ...SUPABASE, STORAGE_PROVIDER: 'noop' });

    expect(createImageStorage(config, logger)).toBeInstanceOf(NoopImageStorage);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('binds R2, with every setting in its place', async () => {
    const storage = createImageStorage(createMockConfig(R2), logger);

    expect(storage).toBeInstanceOf(R2ImageStorage);
    expect(storage.getPublicUrl('a.jpg')).toBe('https://images.example.test/a.jpg');
    const upload = await storage.createSignedUploadUrl('a.jpg', 'image/jpeg');
    expect(upload!.signedUrl).toMatch(
      /^https:\/\/0123456789abcdef0123456789abcdef\.r2\.cloudflarestorage\.com\/shop-pictures\/a\.jpg\?.*Credential=key-id%2F/,
    );
  });

  it('binds Supabase', () => {
    expect(createImageStorage(createMockConfig(SUPABASE), logger)).toBeInstanceOf(
      SupabaseImageStorage,
    );
  });

  it.each([
    'R2_ACCOUNT_ID',
    'R2_BUCKET',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_PUBLIC_BASE_URL',
  ] as const)('falls back to noop, and says so, without %s', (key) => {
    const storage = createImageStorage(createMockConfig({ ...R2, [key]: undefined }), logger);

    expect(storage).toBeInstanceOf(NoopImageStorage);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it.each(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const)(
    'falls back to noop, and says so, without %s',
    (key) => {
      const config = createMockConfig({ ...SUPABASE, [key]: undefined });

      expect(createImageStorage(config, logger)).toBeInstanceOf(NoopImageStorage);
      expect(logger.warn).toHaveBeenCalledTimes(1);
    },
  );
});

describe('uploadOriginFrom', () => {
  it('is the account’s S3 address with R2, not the public one', () => {
    expect(uploadOriginFrom(createMockConfig(R2))).toBe(
      'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com',
    );
  });

  it('is the project address with Supabase', () => {
    expect(uploadOriginFrom(createMockConfig(SUPABASE))).toBe('https://project.example.test');
  });

  it.each([
    ['storage is off', { ...R2, STORAGE_PROVIDER: 'noop' as const }],
    ['the R2 account is missing', { ...R2, R2_ACCOUNT_ID: undefined }],
  ])('is absent when %s', (_, env) => {
    expect(uploadOriginFrom(createMockConfig(env))).toBeUndefined();
  });
});
