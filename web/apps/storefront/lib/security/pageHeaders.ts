import type { NextRequest, NextResponse } from 'next/server';

import { browserApiBaseUrl } from '../api/config';
import { isIndexable, publicBaseUrl, storageOrigin } from '../site';
import { contentSecurityPolicy } from './csp';

export const CSP_HEADER = 'Content-Security-Policy';
export const ROBOTS_HEADER = 'X-Robots-Tag';
const KEEP_OUT = 'noindex, nofollow';

const HTTPS = 'https:';
const DEVELOPMENT = 'development';

/** The API's origin when the browser reaches it by an absolute address, as under `next dev`. */
const otherApiOrigin = (): string | undefined => {
  const base = browserApiBaseUrl();
  return URL.canParse(base) ? new URL(base).origin : undefined;
};

/** The policy for one request, with a nonce nobody can guess. */
export const policyForRequest = (): string =>
  contentSecurityPolicy({
    nonce: btoa(crypto.randomUUID()),
    isDev: process.env.NODE_ENV === DEVELOPMENT,
    isHttps: new URL(publicBaseUrl()).protocol === HTTPS,
    storageOrigin: storageOrigin(),
    apiOrigin: otherApiOrigin(),
  });

/**
 * Puts the policy on the request, where Next reads the nonce for the scripts it writes. Whatever
 * builds the response must forward these headers; the caller's own value is always replaced.
 */
export const announcePolicy = (request: NextRequest, policy: string): void => {
  request.headers.set(CSP_HEADER, policy);
};

/** What every page answers with: the policy, and a request not to be listed unless the shop is. */
export const securePage = (response: NextResponse, policy: string): void => {
  response.headers.set(CSP_HEADER, policy);
  if (!isIndexable()) {
    response.headers.set(ROBOTS_HEADER, KEEP_OUT);
  }
};
