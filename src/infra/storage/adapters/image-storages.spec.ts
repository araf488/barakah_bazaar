import { createClient } from '@supabase/supabase-js';
import { PinoLogger } from 'nestjs-pino';
import { createMockLogger } from '../../../../test/support/mocks';
import { NoopImageStorage } from './noop-image.storage';
import { R2ImageStorage, R2Settings } from './r2-image.storage';
import { SupabaseImageStorage } from './supabase-image.storage';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const PATH = 'products/prod-1/abc.jpg';

const r2Settings = (overrides: Partial<R2Settings> = {}): R2Settings => ({
  accountId: ACCOUNT,
  bucket: 'shop-pictures',
  accessKeyId: 'key-id',
  secretAccessKey: 'key-value',
  publicBaseUrl: 'https://images.example.test',
  ...overrides,
});

let logger: jest.Mocked<PinoLogger>;

beforeEach(() => {
  logger = createMockLogger();
});

describe('R2ImageStorage', () => {
  it('signs an upload of one file and type, to the bucket on the S3 address, for five minutes', async () => {
    const storage = new R2ImageStorage(r2Settings(), logger);

    const upload = await storage.createSignedUploadUrl(PATH, 'image/jpeg');

    const url = new URL(upload!.signedUrl);
    expect(url.origin).toBe(`https://${ACCOUNT}.r2.cloudflarestorage.com`);
    expect(url.pathname).toBe('/shop-pictures/products/prod-1/abc.jpg');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-type;host');
    expect(url.searchParams.get('X-Amz-Credential')).toMatch(
      /^key-id\/\d{8}\/auto\/s3\/aws4_request$/,
    );
    expect(upload!.expiresInSeconds).toBe(300);
  });

  it('never puts the secret in the address', async () => {
    const upload = await new R2ImageStorage(r2Settings(), logger).createSignedUploadUrl(
      PATH,
      'image/jpeg',
    );

    expect(upload!.signedUrl).not.toContain('key-value');
  });

  it.each(['https://images.example.test', 'https://images.example.test/'])(
    'serves a stored file from the public address %s',
    (publicBaseUrl) => {
      const storage = new R2ImageStorage(r2Settings({ publicBaseUrl }), logger);

      expect(storage.isConfigured).toBe(true);
      expect(storage.getPublicUrl(PATH)).toBe(
        'https://images.example.test/products/prod-1/abc.jpg',
      );
    },
  );

  it('keeps an odd path inside the public address', () => {
    expect(new R2ImageStorage(r2Settings(), logger).getPublicUrl('/evil.test/a?b#c')).toBe(
      'https://images.example.test//evil.test/a%3Fb%23c',
    );
  });

  it('answers null and logs, without the secret, when an address cannot be built', async () => {
    const storage = new R2ImageStorage(
      r2Settings({ accountId: 'not a host', publicBaseUrl: 'nowhere' }),
      logger,
    );

    await expect(storage.createSignedUploadUrl(PATH, 'image/jpeg')).resolves.toBeNull();
    expect(storage.getPublicUrl(PATH)).toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('key-value');
  });
});

describe('SupabaseImageStorage', () => {
  const bucket = { createSignedUploadUrl: jest.fn(), getPublicUrl: jest.fn() };
  const from = jest.fn(() => bucket);
  let storage: SupabaseImageStorage;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createClient).mockReturnValue({ storage: { from } } as never);
    storage = new SupabaseImageStorage('https://project.example.test', 'role-key', logger);
  });

  it('signs an upload to the product-images bucket', async () => {
    bucket.createSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: 'https://upload.example.test', token: 't', path: PATH },
      error: null,
    });

    await expect(storage.createSignedUploadUrl(PATH)).resolves.toEqual({
      signedUrl: 'https://upload.example.test',
      expiresInSeconds: 300,
    });
    expect(from).toHaveBeenCalledWith('product-images');
    expect(bucket.createSignedUploadUrl).toHaveBeenCalledWith(PATH);
  });

  it('answers null and logs when Supabase refuses', async () => {
    bucket.createSignedUploadUrl.mockResolvedValue({ data: null, error: new Error('no bucket') });

    await expect(storage.createSignedUploadUrl(PATH)).resolves.toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('answers null and logs when the client throws', async () => {
    bucket.createSignedUploadUrl.mockRejectedValue(new Error('offline'));
    bucket.getPublicUrl.mockImplementation(() => {
      throw new Error('bad path');
    });

    await expect(storage.createSignedUploadUrl(PATH)).resolves.toBeNull();
    expect(storage.getPublicUrl(PATH)).toBeNull();
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it('gives the public address of a stored file', () => {
    bucket.getPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.example.test/a.jpg' } });

    expect(storage.getPublicUrl(PATH)).toBe('https://cdn.example.test/a.jpg');
  });
});

describe('NoopImageStorage', () => {
  it('refuses uploads and has no addresses', async () => {
    const storage = new NoopImageStorage();

    expect(storage.isConfigured).toBe(false);
    await expect(storage.createSignedUploadUrl()).resolves.toBeNull();
    expect(storage.getPublicUrl()).toBeNull();
  });
});
