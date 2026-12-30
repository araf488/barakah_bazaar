import { afterEach, describe, expect, it, vi } from 'vitest';

import { absoluteUrl, isIndexable, publicBaseUrl, storageOrigin } from '../site';

afterEach(() => vi.unstubAllEnvs());

describe('site settings', () => {
  it('reads the public address, without a trailing slash', () => {
    vi.stubEnv('WEB_PUBLIC_BASE_URL', 'https://shop.example.test/');
    expect(publicBaseUrl()).toBe('https://shop.example.test');
  });

  it.each([undefined, ''])('falls back to the local address when it is %j', (value) => {
    vi.stubEnv('WEB_PUBLIC_BASE_URL', value);
    expect(publicBaseUrl()).toBe('http://localhost:3000');
  });

  it('names the image storage by origin alone', () => {
    vi.stubEnv('WEB_STORAGE_BASE_URL', 'https://files.example.test/storage/v1');
    expect(storageOrigin()).toBe('https://files.example.test');
  });

  it.each([undefined, ''])('has no image storage when it is %j', (value) => {
    vi.stubEnv('WEB_STORAGE_BASE_URL', value);
    expect(storageOrigin()).toBeUndefined();
  });

  it.each([
    ['true', true],
    ['false', false],
    ['', false],
    [undefined, false],
  ])('lets search engines in for %j: %s', (value, expected) => {
    vi.stubEnv('WEB_INDEXABLE', value);
    expect(isIndexable()).toBe(expected);
  });

  it('completes a path and leaves a full address alone', () => {
    vi.stubEnv('WEB_PUBLIC_BASE_URL', 'https://shop.example.test');
    expect(absoluteUrl('/images/a.webp')).toBe('https://shop.example.test/images/a.webp');
    expect(absoluteUrl('https://files.example.test/b.webp')).toBe(
      'https://files.example.test/b.webp',
    );
  });
});
