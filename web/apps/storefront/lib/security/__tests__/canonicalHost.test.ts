// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { canonicalHostRedirect } from '../canonicalHost';

const from = (host: string, path = '/bn') =>
  canonicalHostRedirect(new NextRequest(`http://127.0.0.1:3100${path}`, { headers: { host } }));

describe('canonicalHostRedirect', () => {
  beforeEach(() => vi.stubEnv('WEB_PUBLIC_BASE_URL', 'https://shop.example.test'));
  afterEach(() => vi.unstubAllEnvs());

  it('sends www to the same page on the one address, for good', () => {
    const response = from('www.shop.example.test', '/en/p/ajwa-dates?reviews=2');
    expect(response?.status).toBe(308);
    expect(response?.headers.get('location')).toBe(
      'https://shop.example.test/en/p/ajwa-dates?reviews=2',
    );
  });

  it.each([
    'shop.example.test',
    '127.0.0.1:3100',
    'www.elsewhere.test',
    'www.shop.example.test.evil.test',
  ])('leaves %s alone', (host) => {
    expect(from(host)).toBeUndefined();
  });

  it('never leaves the site for a path that looks like another host', () => {
    const response = from('www.shop.example.test', '//elsewhere.test/login');
    expect(new URL(response?.headers.get('location') ?? '').host).toBe('shop.example.test');
  });
});
