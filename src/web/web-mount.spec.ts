import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LoggerService } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { createMockConfig } from '../../test/support/mocks';
import { WebMountState } from './web-mount-state';
import { mountWeb, shouldMountWeb, WebMountOptions, webMountOptionsFrom } from './web-mount';

const INTERNAL_API_BASE_URL = 'http://127.0.0.1:4321/api/v1';

interface Fixture {
  root: string;
  storefrontDir: string;
}

/** A temp directory laid out like a finished `npm run web:build`, minus whatever is skipped. */
const createFixture = (skip: { nextBuild?: boolean } = {}): Fixture => {
  const root = mkdtempSync(join(tmpdir(), 'web-mount-spec-'));
  const storefrontDir = join(root, 'storefront');
  mkdirSync(storefrontDir, { recursive: true });
  if (!skip.nextBuild) {
    mkdirSync(join(storefrontDir, '.next'));
  }
  return { root, storefrontDir };
};

const createLogger = (): jest.Mocked<LoggerService> => ({
  log: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
});

const createApp = (): { app: NestExpressApplication; use: jest.Mock } => {
  const use = jest.fn();
  return { app: { use } as unknown as NestExpressApplication, use };
};

describe('mountWeb', () => {
  let fixture: Fixture | undefined;
  const WEB_KEYS = [
    'WEB_INTERNAL_API_BASE_URL',
    'WEB_PUBLIC_BASE_URL',
    'WEB_STORAGE_BASE_URL',
    'WEB_INDEXABLE',
  ];
  const original = WEB_KEYS.map((key) => [key, process.env[key]] as const);

  afterEach(() => {
    if (fixture) {
      rmSync(fixture.root, { recursive: true, force: true });
      fixture = undefined;
    }
    original.forEach(([key, value]) => {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    });
  });

  const optionsFor = (current: Fixture, overrides: Partial<WebMountOptions> = {}) => ({
    apiPrefix: 'api',
    storefrontDir: current.storefrontDir,
    internalApiBaseUrl: INTERNAL_API_BASE_URL,
    publicBaseUrl: 'https://shop.example.test',
    storageBaseUrl: 'https://files.example.test',
    indexable: true,
    createNextHandler: jest.fn().mockResolvedValue(jest.fn()),
    logger: createLogger(),
    ...overrides,
  });

  describe('missing build output', () => {
    it('fails naming the storefront .next path when the storefront was never built', async () => {
      fixture = createFixture({ nextBuild: true });
      const { app } = createApp();

      await expect(mountWeb(app, optionsFor(fixture))).rejects.toThrow(
        `WEB_ENABLED=true but the web build output is missing: ${fixture.storefrontDir}/.next. Run "npm run web:build" before starting.`,
      );
    });

    it('never prepares Next and never mounts anything when a build is missing, so half a site is never served', async () => {
      fixture = createFixture({ nextBuild: true });
      const { app, use } = createApp();
      const options = optionsFor(fixture);

      await expect(mountWeb(app, options)).rejects.toThrow(Error);

      expect(options.createNextHandler).not.toHaveBeenCalled();
      expect(use).not.toHaveBeenCalled();
    });

    it('logs the failure with the error first and a literal message', async () => {
      fixture = createFixture({ nextBuild: true });
      const { app } = createApp();
      const options = optionsFor(fixture);

      await expect(mountWeb(app, options)).rejects.toThrow(Error);

      expect(options.logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        'Web mount failed; refusing to start without the web build',
      );
    });
  });

  describe('a complete build', () => {
    it('prepares Next from the storefront directory', async () => {
      fixture = createFixture();
      const { app } = createApp();
      const options = optionsFor(fixture);

      await mountWeb(app, options);

      expect(options.createNextHandler).toHaveBeenCalledWith(fixture.storefrontDir);
    });

    it('sets WEB_INTERNAL_API_BASE_URL before Next is prepared, so server-side fetches hit the real port', async () => {
      fixture = createFixture();
      delete process.env.WEB_INTERNAL_API_BASE_URL;
      const { app } = createApp();
      let seenAtPrepare: string | undefined;
      const options = optionsFor(fixture, {
        createNextHandler: jest.fn().mockImplementation(() => {
          seenAtPrepare = process.env.WEB_INTERNAL_API_BASE_URL;
          return Promise.resolve(jest.fn());
        }),
      });

      await mountWeb(app, options);

      expect(seenAtPrepare).toBe('http://127.0.0.1:4321/api/v1');
    });

    it('hands the storefront its public address, image storage and search listing before Next is prepared', async () => {
      fixture = createFixture();
      const { app } = createApp();
      let seen: (string | undefined)[] = [];
      const options = optionsFor(fixture, {
        createNextHandler: jest.fn().mockImplementation(() => {
          seen = [
            process.env.WEB_PUBLIC_BASE_URL,
            process.env.WEB_STORAGE_BASE_URL,
            process.env.WEB_INDEXABLE,
          ];
          return Promise.resolve(jest.fn());
        }),
      });

      await mountWeb(app, options);

      expect(seen).toEqual(['https://shop.example.test', 'https://files.example.test', 'true']);
    });

    it('leaves the storage address empty when image storage is not set up', async () => {
      fixture = createFixture();
      const { app } = createApp();

      await mountWeb(app, optionsFor(fixture, { storageBaseUrl: undefined, indexable: false }));

      expect(process.env.WEB_STORAGE_BASE_URL).toBe('');
      expect(process.env.WEB_INDEXABLE).toBe('false');
    });

    it('registers exactly one Express middleware', async () => {
      fixture = createFixture();
      const { app, use } = createApp();

      await mountWeb(app, optionsFor(fixture));

      expect(use).toHaveBeenCalledTimes(1);
      expect(use).toHaveBeenCalledWith(expect.any(Function));
    });

    it('fails and mounts nothing when preparing Next throws', async () => {
      fixture = createFixture();
      const { app, use } = createApp();
      const options = optionsFor(fixture, {
        createNextHandler: jest.fn().mockRejectedValue(new Error('next prepare failed')),
      });

      await expect(mountWeb(app, options)).rejects.toThrow('next prepare failed');

      expect(use).not.toHaveBeenCalled();
    });
  });
});

describe('shouldMountWeb', () => {
  it('is false when WEB_ENABLED is off, so main.ts never calls mountWeb', () => {
    expect(shouldMountWeb(createMockConfig({ WEB_ENABLED: false }))).toBe(false);
  });

  it('is true when WEB_ENABLED is on', () => {
    expect(shouldMountWeb(createMockConfig({ WEB_ENABLED: true }))).toBe(true);
  });
});

describe('webMountOptionsFrom', () => {
  it('derives the build directories from the repository root and passes the API prefix and internal URL through', () => {
    const options = webMountOptionsFrom(
      createMockConfig({
        API_PREFIX: 'api',
        WEB_INTERNAL_API_BASE_URL: 'http://127.0.0.1:3000/api/v1',
        APP_PUBLIC_BASE_URL: 'https://shop.example.test',
        STORAGE_PROVIDER: 'supabase',
        SUPABASE_URL: 'https://files.example.test',
        NODE_ENV: 'production',
        SEARCH_LISTING_ENABLED: true,
      }),
      '/srv/app',
    );

    expect(options).toEqual({
      apiPrefix: 'api',
      storefrontDir: '/srv/app/web/apps/storefront',
      internalApiBaseUrl: 'http://127.0.0.1:3000/api/v1',
      publicBaseUrl: 'https://shop.example.test',
      storageBaseUrl: 'https://files.example.test',
      indexable: true,
    });
  });

  it.each(['development', 'test', 'staging'] as const)(
    'keeps the %s environment out of search engines even with listing switched on',
    (NODE_ENV) => {
      const config = createMockConfig({ NODE_ENV, SEARCH_LISTING_ENABLED: true });

      expect(webMountOptionsFrom(config, '/srv/app').indexable).toBe(false);
    },
  );

  it('keeps production out of search engines until listing is switched on', () => {
    const config = createMockConfig({ NODE_ENV: 'production', SEARCH_LISTING_ENABLED: false });

    expect(webMountOptionsFrom(config, '/srv/app').indexable).toBe(false);
  });
});

describe('WebMountState', () => {
  it('starts unprepared', () => {
    expect(new WebMountState().isPrepared).toBe(false);
  });

  it('is prepared once marked', () => {
    const state = new WebMountState();

    state.markPrepared();

    expect(state.isPrepared).toBe(true);
  });
});
