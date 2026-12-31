import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { getStaffOrder, listStaffOrders, staffOrdersApi } = await import('../api');
const { staffCaller } = await import('../../session');

const CALLER = { deviceId: 'd', accessToken: 'staff-at' };

beforeEach(() => {
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', 'http://api.internal/api/v1');
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('listStaffOrders', () => {
  it('asks for a page of twenty with the filters, as the staff member', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], meta: {} }));
    vi.stubGlobal('fetch', fetchMock);

    await listStaffOrders({ page: 2, status: 'PLACED', search: 'BB-1' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'http://api.internal/api/v1/admin/orders?page=2&limit=20&status=PLACED&search=BB-1',
    );
    expect(init.headers).toMatchObject({ Authorization: 'Bearer staff-at' });
  });

  it('asks for the payments to check', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], meta: {} }));
    vi.stubGlobal('fetch', fetchMock);

    await listStaffOrders({ page: 1, paymentHeld: true });

    expect(fetchMock.mock.calls[0]![0]).toBe(
      'http://api.internal/api/v1/admin/orders?page=1&limit=20&paymentHeld=true',
    );
  });

  it('answers 401 without asking the API when there is no staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(listStaffOrders({ page: 1 })).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('getStaffOrder', () => {
  it('reads one order from the staff route', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'o1' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getStaffOrder('o1')).resolves.toEqual({ ok: true, data: { id: 'o1' } });
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api.internal/api/v1/admin/orders/o1');
  });
});

describe('staffOrdersApi.transition', () => {
  it('patches the status with the note, and keeps the refusal’s reason', async () => {
    const message = 'An order cannot go from DELIVERED to PICKING.';
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ message }, 409));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      staffOrdersApi.transition(CALLER, 'o1', 'PICKING', 'Packed', false),
    ).resolves.toEqual({
      ok: false,
      status: 409,
      message,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api.internal/api/v1/admin/orders/o1/status');
    expect(init).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ status: 'PICKING', note: 'Packed' }),
    });
  });

  it('sends no note when there is none', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'o1' }));
    vi.stubGlobal('fetch', fetchMock);

    await staffOrdersApi.transition(CALLER, 'o1', 'CONFIRMED', null, false);

    expect((fetchMock.mock.calls[0]![1] as RequestInit).body).toBe(
      JSON.stringify({ status: 'CONFIRMED' }),
    );
  });

  it('says that the customer was called, when they were', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'o1' }));
    vi.stubGlobal('fetch', fetchMock);

    await staffOrdersApi.transition(CALLER, 'o1', 'CONFIRMED', null, true);

    expect((fetchMock.mock.calls[0]![1] as RequestInit).body).toBe(
      JSON.stringify({ status: 'CONFIRMED', calledCustomer: true }),
    );
  });
});
