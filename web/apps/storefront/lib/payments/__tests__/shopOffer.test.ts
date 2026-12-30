import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../test/fixtures';
import { fetchTakesOnlinePayment } from '../shopOffer';

describe('fetchTakesOnlinePayment', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv('WEB_INTERNAL_API_BASE_URL', 'http://api.internal/api/v1');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    [['CASH_ON_DELIVERY', 'SSLCOMMERZ'], true],
    [['CASH_ON_DELIVERY', 'BKASH'], true],
    [['CASH_ON_DELIVERY'], false],
    [['CASH_ON_DELIVERY', 'NAGAD'], false],
  ])('reads %j as %s', async (methods, takesOnline) => {
    fetchMock.mockResolvedValue(jsonResponse({ methods }));
    await expect(fetchTakesOnlinePayment()).resolves.toBe(takesOnline);
  });

  it('asks the public route, and keeps the answer for five minutes', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ methods: ['CASH_ON_DELIVERY'] }));
    await fetchTakesOnlinePayment();
    const [url, init] = fetchMock.mock.calls[0] as [string, { next: unknown }];
    expect(url).toBe('http://api.internal/api/v1/payments/methods');
    expect(init.next).toEqual({ revalidate: 300 });
  });

  it('promises cash alone when the API is down, so the page still renders', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(fetchTakesOnlinePayment()).resolves.toBe(false);
    expect(log).toHaveBeenCalled();
  });
});
