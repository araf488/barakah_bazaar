import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { guestDetails } from '../../../test/guest';
import { guestApi } from '../api';

const CALLER = { deviceId: 'd', userAgent: 'UA', clientIp: '203.0.113.7' };
const LINES = [{ variantId: 'v-500', quantity: 2 }];
const PROOF = { orderNumber: 'BB-1', phone: '01712345678' };
const BASE = 'http://api.internal/api/v1/guest-orders';

const fetchMock = vi.fn();
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, method: init.method, body: JSON.parse(String(init.body)), headers: init.headers };
};

beforeEach(() => {
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', 'http://api.internal/api/v1');
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('guestApi', () => {
  it.each([
    ['quote', `${BASE}/quote`],
    ['slots', `${BASE}/delivery-slots`],
  ] as const)(
    '%s sends the basket and the place, and nothing about the person',
    async (call, url) => {
      await guestApi[call](CALLER, LINES, guestDetails());

      expect(sent()).toMatchObject({ url, method: 'POST' });
      expect(sent().body).toEqual({
        lines: LINES,
        division: 'Dhaka',
        district: 'Dhaka',
        unit: 'Savar',
      });
    },
  );

  it('places the order for the visitor, not for this server', async () => {
    const input = {
      ...guestDetails(),
      lines: LINES,
      language: 'BN' as const,
      paymentMethod: 'CASH_ON_DELIVERY' as const,
      seenTotalPoysha: 256_000,
    };
    await guestApi.place(CALLER, input);

    expect(sent()).toMatchObject({ url: BASE, method: 'POST', body: input });
    expect(sent().headers).toMatchObject({ 'X-Forwarded-For': '203.0.113.7' });
    expect(sent().headers).not.toHaveProperty('Authorization');
  });

  it.each([
    ['find', `${BASE}/find`],
    ['pay', `${BASE}/payments`],
  ] as const)('%s proves the order in the body, never in the address', async (call, url) => {
    await guestApi[call](CALLER, PROOF);
    expect(sent()).toMatchObject({ url, method: 'POST', body: PROOF });
  });
});
