import { cookies, headers } from 'next/headers';

import type { CallerContext } from '../auth/api';
import { browserOf } from '../auth/browser';
import { SESSION_COOKIE } from '../auth/cookies';

/**
 * Whoever is on the page, signed in or not, for the API's public routes. It carries the browser's
 * address, so that rate limits count the visitor and not this server.
 */
export const visitorCaller = async (): Promise<CallerContext> => {
  const [jar, incoming] = await Promise.all([cookies(), headers()]);
  return { deviceId: jar.get(SESSION_COOKIE.device)?.value ?? '', ...browserOf(incoming) };
};
