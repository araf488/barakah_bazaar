import { describe, expect, it } from 'vitest';

import { contentSecurityPolicy, type CspContext } from '../csp';

const context = (overrides: Partial<CspContext> = {}): CspContext => ({
  nonce: 'abc123',
  isDev: false,
  isHttps: true,
  storageOrigin: 'https://files.example.test',
  apiOrigin: undefined,
  ...overrides,
});

/** One directive's sources, or `undefined` when the policy does not set it. */
const directive = (policy: string, name: string): string | undefined =>
  policy
    .split('; ')
    .find((part) => part === name || part.startsWith(`${name} `))
    ?.slice(name.length + 1);

describe('contentSecurityPolicy', () => {
  it('is, in production, exactly this', () => {
    expect(contentSecurityPolicy(context()).split('; ')).toEqual([
      "default-src 'self'",
      "script-src 'self' 'nonce-abc123'",
      "style-src 'self'",
      "style-src-attr 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self'",
      "connect-src 'self' https://files.example.test",
      "form-action 'self' https://*.sslcommerz.com https://*.bkash.com https://*.bka.sh",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      'upgrade-insecure-requests',
    ]);
  });

  it('connects to this site alone while image storage is not set up', () => {
    const policy = contentSecurityPolicy(context({ storageOrigin: undefined }));
    expect(directive(policy, 'connect-src')).toBe("'self'");
  });

  it('does not upgrade links on a site served over http, which would break it', () => {
    expect(contentSecurityPolicy(context({ isHttps: false }))).not.toContain('upgrade-insecure');
  });

  it('lets the dev server evaluate, inject styles, reload and reach its API', () => {
    const policy = contentSecurityPolicy(
      context({ isDev: true, apiOrigin: 'http://localhost:3000' }),
    );
    expect(directive(policy, 'script-src')).toBe("'self' 'nonce-abc123' 'unsafe-eval'");
    expect(directive(policy, 'style-src')).toBe("'self' 'unsafe-inline'");
    expect(directive(policy, 'connect-src')).toBe(
      "'self' https://files.example.test http://localhost:3000 ws:",
    );
  });
});
