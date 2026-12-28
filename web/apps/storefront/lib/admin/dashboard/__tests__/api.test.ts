import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const {
  getActivity,
  getCatalogReport,
  getCustomerReport,
  getNewCustomers,
  getProblems,
  getProfit,
  getPromotionReport,
  getSales,
  getStaffReport,
  getStockAlerts,
  getTodayBoard,
  getWaitingReviews,
} = await import('../api');
const { staffCaller } = await import('../../session');

const BASE = 'http://api.internal/api/v1';
const READS = [
  ['today', getTodayBoard],
  ['problems', getProblems],
  ['stock', getStockAlerts],
  ['reviews', getWaitingReviews],
  ['sales?range=7d', () => getSales('7d')],
  ['catalog?range=30d', () => getCatalogReport('30d')],
  ['promotions?range=90d', () => getPromotionReport('90d')],
  ['customers?range=today', () => getCustomerReport('today')],
  ['profit?range=7d', () => getProfit('7d')],
  ['new-customers', getNewCustomers],
  ['staff?range=7d', () => getStaffReport('7d')],
  ['staff/feed', () => getActivity({})],
  [
    'staff/feed?actorId=u-1&kind=sign-in&cursor=abc',
    () => getActivity({ actorId: 'u-1', kind: 'sign-in', cursor: 'abc' }),
  ],
] as const;

beforeEach(() => {
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', BASE);
  vi.mocked(staffCaller).mockResolvedValue({ deviceId: 'd', accessToken: 'staff-at' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe.each(READS)('the %s read', (section, load) => {
  it('asks its own route as the signed-in staff member', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ section }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(load()).resolves.toEqual({ ok: true, data: { section } });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/admin/dashboard/${section}`);
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer staff-at' });
  });

  it('hands a refusal over as a value', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, 503)));

    await expect(load()).resolves.toEqual({ ok: false, status: 503 });
  });

  it('answers 401 without a staff session, calling nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(load()).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
