// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import proxy, { config } from '../proxy';

const ORIGIN = 'http://localhost:3000';

const run = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`${ORIGIN}${path}`, { headers }));

/** Next anchors a string matcher at both ends; this mirrors that for the assertions below. */
const matches = (path: string): boolean => new RegExp(`^${config.matcher}$`).test(path);

describe('locale proxy', () => {
  it('redirects the bare root to Bangla', async () => {
    const res = await run('/');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(`${ORIGIN}/bn`);
  });

  it('keeps Bangla for a browser that asks for English', async () => {
    const res = await run('/', { 'accept-language': 'en-US,en;q=0.9' });
    expect(res.headers.get('location')).toBe(`${ORIGIN}/bn`);
  });

  it('carries the query string of an unprefixed email link into the locale', async () => {
    const res = await run('/verify-email?token=abc123');
    expect(res.headers.get('location')).toBe(`${ORIGIN}/bn/verify-email?token=abc123`);
  });

  it('brings a shopper back from paying in the language they left in', async () => {
    const result = '/checkout/payment-result?order=BB-7&outcome=paid';
    const back = async (cookie?: string) =>
      (await run(result, cookie ? { cookie } : {})).headers.get('location');

    await expect(back('bb_pay_locale=en')).resolves.toBe(`${ORIGIN}/en${result}`);
    await expect(back('bb_pay_locale=fr')).resolves.toBe(`${ORIGIN}/bn${result}`);
    await expect(back()).resolves.toBe(`${ORIGIN}/bn${result}`);
  });

  it('uses that language for the payment result alone', async () => {
    const res = await run('/', { cookie: 'bb_pay_locale=en' });
    expect(res.headers.get('location')).toBe(`${ORIGIN}/bn`);
  });

  it.each(['/bn', '/en/p/ajwa-dates'])('lets the prefixed path %s through', async (path) => {
    const res = await run(path);
    expect(res.headers.get('location')).toBeNull();
  });

  it.each(['/', '/bn', '/en/account', '/verify-email'])('runs on the page path %s', (path) => {
    expect(matches(path)).toBe(true);
  });

  it.each(['/api/v1/health', '/_next/static/app.js', '/favicon.ico'])(
    'never runs on %s',
    (path) => {
      expect(matches(path)).toBe(false);
    },
  );
});

describe('staff portal paths', () => {
  it.each(['/admin', '/admin/sign-in', '/admin/orders/1'])('runs on %s', (path) => {
    expect(matches(path)).toBe(true);
  });

  it('never puts the portal into a locale', async () => {
    const res = await run('/admin/sign-in');
    expect(res.headers.get('location')).toBeNull();
    expect(res.status).toBe(200);
  });

  it('still sends /administrator, a shop path, into a locale', async () => {
    const res = await run('/administrator');
    expect(res.headers.get('location')).toBe(`${ORIGIN}/bn/administrator`);
  });
});

describe('page headers', () => {
  beforeEach(() => {
    vi.stubEnv('WEB_PUBLIC_BASE_URL', 'https://shop.example.test');
    vi.stubEnv('WEB_INDEXABLE', 'true');
  });
  afterEach(() => vi.unstubAllEnvs());

  const nonceIn = (policy: string | null): string | undefined =>
    /'nonce-([^']+)'/.exec(policy ?? '')?.[1];

  /** The request header the render that follows will see, as Next passes it on. */
  const forwarded = (res: Response): string | null =>
    res.headers.get('x-middleware-request-content-security-policy');

  it.each(['/bn', '/en/p/ajwa-dates', '/admin/sign-in'])(
    'gives %s a policy, and the render the same one to take its nonce from',
    async (path) => {
      const res = await run(path);
      const policy = res.headers.get('content-security-policy');
      expect(policy).toContain("default-src 'self'");
      expect(nonceIn(policy)).toBeTruthy();
      expect(forwarded(res)).toBe(policy);
    },
  );

  it('never uses a nonce twice', async () => {
    const [first, second] = await Promise.all([run('/bn'), run('/bn')]);
    expect(nonceIn(first.headers.get('content-security-policy'))).not.toBe(
      nonceIn(second.headers.get('content-security-policy')),
    );
  });

  it('ignores a policy the caller sent, whose nonce they would know', async () => {
    const res = await run('/bn', { 'content-security-policy': "script-src 'nonce-known'" });
    expect(forwarded(res)).not.toContain('nonce-known');
  });

  it('asks search engines to stay away everywhere but production', async () => {
    expect((await run('/bn')).headers.get('x-robots-tag')).toBeNull();
    vi.stubEnv('WEB_INDEXABLE', 'false');
    expect((await run('/bn')).headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('leaves naming the other language to the pages meant for search', async () => {
    expect((await run('/en/account')).headers.get('link')).toBeNull();
  });

  it('sends www to the one address before anything else', async () => {
    const res = await run('/en/p/ajwa-dates', { host: 'www.shop.example.test' });
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://shop.example.test/en/p/ajwa-dates');
    expect(res.headers.get('set-cookie')).toBeNull();
  });
});
