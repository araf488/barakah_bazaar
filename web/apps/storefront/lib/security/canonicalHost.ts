import { type NextRequest, NextResponse } from 'next/server';

import { publicBaseUrl } from '../site';

const WWW = 'www.';
const PERMANENT = 308;

/**
 * One address for the shop: `www.` answers with a permanent redirect to the same page without it,
 * so search engines never see two copies and a session cookie is never split between them.
 */
export const canonicalHostRedirect = (request: NextRequest): NextResponse | undefined => {
  const target = new URL(publicBaseUrl());
  if (request.headers.get('host') !== `${WWW}${target.host}`) {
    return undefined;
  }
  // Assigned part by part: a path such as `//elsewhere.test` must stay a path on this site.
  target.pathname = request.nextUrl.pathname;
  target.search = request.nextUrl.search;
  return NextResponse.redirect(target, PERMANENT);
};
