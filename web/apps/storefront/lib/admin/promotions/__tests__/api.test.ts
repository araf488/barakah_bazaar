import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { getStaffPromotion, listStaffPromotions, staffPromotionApi } = await import('../api');
const { staffCaller } = await import('../../session');

const CALLER = { deviceId: 'd', accessToken: 'staff-at' };
const BASE = 'http://api.internal/api/v1';

beforeEach(() => {
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', BASE);
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const calls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([url, init]) => [
    url,
    (init as RequestInit).method,
    (init as RequestInit).body,
  ]);

const INPUT = {
  code: 'EID25',
  nameEn: 'Eid sale',
  nameBn: null,
  type: 'PERCENTAGE',
  value: 25,
  minSubtotalPoysha: 0,
  maxDiscountPoysha: null,
  startsAt: '2026-12-20T03:00:00.000Z',
  endsAt: null,
  usageLimit: null,
  perCustomerLimit: null,
  isActive: true,
  isPublic: false,
} as const;

describe('reads', () => {
  it('lists promo codes 50 to a page', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await listStaffPromotions(1);
    await listStaffPromotions(3);

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/promotions?page=1&pageSize=50`, 'GET', undefined],
      [`${BASE}/admin/promotions?page=3&pageSize=50`, 'GET', undefined],
    ]);
  });

  it('reads one promo code, encoding its id', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await getStaffPromotion('p/1');

    expect(calls(fetchMock)).toEqual([[`${BASE}/admin/promotions/p%2F1`, 'GET', undefined]]);
  });

  it('answers 401 without a staff session, calling nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(listStaffPromotions(4)).resolves.toEqual({ ok: false, status: 401 });
    await expect(getStaffPromotion('p9')).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('writes', () => {
  it('creates with POST and updates with PATCH, each sending the whole body', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await staffPromotionApi.create(CALLER, INPUT);
    await staffPromotionApi.update(CALLER, 'p/1', INPUT);

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/promotions`, 'POST', JSON.stringify(INPUT)],
      [`${BASE}/admin/promotions/p%2F1`, 'PATCH', JSON.stringify(INPUT)],
    ]);
  });

  it('keeps the refusal’s message, so a taken code is named', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ message: 'That code is already used.' }, 409)),
    );

    await expect(staffPromotionApi.create(CALLER, INPUT)).resolves.toEqual({
      ok: false,
      status: 409,
      message: 'That code is already used.',
    });
  });
});
