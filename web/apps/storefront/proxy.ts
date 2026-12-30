import createMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';

import { routing } from './i18n/routing';
import { isAdminPath, maintainStaffSession } from './lib/admin/proxySession';
import { maintainSession } from './lib/auth/proxySession';
import { RETURN_LOCALE_COOKIE, returnLocaleFor } from './lib/payments/returnLocale';
import { canonicalHostRedirect } from './lib/security/canonicalHost';
import { announcePolicy, policyForRequest, securePage } from './lib/security/pageHeaders';

const localeMiddleware = createMiddleware(routing);

/** The locale step for one request: a shopper back from paying returns to the language they left. */
const localeStep = (request: NextRequest): NextResponse => {
  const returning = returnLocaleFor(
    request.nextUrl.pathname,
    request.cookies.get(RETURN_LOCALE_COOKIE)?.value,
  );
  return returning
    ? createMiddleware({ ...routing, defaultLocale: returning })(request)
    : localeMiddleware(request);
};

/** The response a page render continues from, with the visitor's or staff member's session kept. */
const pageStep = async (request: NextRequest): Promise<NextResponse> => {
  if (isAdminPath(request.nextUrl.pathname)) {
    const response = NextResponse.next({ request: { headers: request.headers } });
    await maintainStaffSession(request, response);
    return response;
  }
  const response = localeStep(request);
  await maintainSession(request, response);
  return response;
};

/**
 * Every page request: send `www.` to the one address, redirect unprefixed paths into a locale
 * (`/` → `/bn`), then make sure the visitor has a device id and, if their access cookie has
 * lapsed, a refreshed session. Cookies set here are visible to the render that follows. The staff
 * portal under `/admin` has no locale and its own session cookies. Every page leaves with a
 * Content-Security-Policy of its own.
 */
export default async function proxy(request: NextRequest) {
  const elsewhere = canonicalHostRedirect(request);
  if (elsewhere) {
    return elsewhere;
  }
  const policy = policyForRequest();
  announcePolicy(request, policy);
  const response = await pageStep(request);
  securePage(response, policy);
  return response;
}

export const config = {
  // `api` never reaches Next in the monolith (src/web/web-route.ts answers it), but `next dev`
  // runs on its own, so it is excluded here too. Paths with a dot are files. Next reads this
  // statically: it must stay a literal.
  matcher: '/((?!api|_next|_vercel|.*\\..*).*)',
};
