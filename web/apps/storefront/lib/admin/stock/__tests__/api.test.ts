import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const {
  getProductStock,
  listBatches,
  listHubs,
  listStock,
  listStockChanges,
  searchPacks,
  staffStockApi,
} = await import('../api');
const { staffCaller } = await import('../../session');

const CALLER = { deviceId: 'd', accessToken: 'staff-at' };
const BASE = 'http://api.internal/api/v1';
const STOCK = `${BASE}/admin/inventory`;

beforeEach(() => {
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', BASE);
  vi.mocked(staffCaller).mockResolvedValue(CALLER);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const stubFetch = () => {
  const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const calls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([url, init]) => [
    url,
    (init as RequestInit).method,
    (init as RequestInit).body,
  ]);

describe('reads', () => {
  it('lists stock 20 to a page with only the filters given', async () => {
    const fetchMock = stubFetch();

    await listStock({ page: 1 });
    await listStock({ page: 2, show: 'out', hub: 'h1', search: 'ajwa dates' });
    await listStock({ page: 1, show: 'low' });

    expect(calls(fetchMock)).toEqual([
      [`${STOCK}?page=1&limit=20`, 'GET', undefined],
      [`${STOCK}?page=2&limit=20&warehouseId=h1&search=ajwa+dates&level=out`, 'GET', undefined],
      [`${STOCK}?page=1&limit=20&level=low`, 'GET', undefined],
    ]);
  });

  it('asks for what expires within 7 days, not for a level', async () => {
    const fetchMock = stubFetch();

    await listStock({ page: 1, show: 'expiring' });

    expect(calls(fetchMock)[0]![0]).toBe(`${STOCK}?page=1&limit=20&expiringWithinDays=7`);
  });

  it('reads the hubs, closed ones too, and one product with its lists ten at a time', async () => {
    const fetchMock = stubFetch();

    await listHubs();
    await getProductStock('p/1');
    await listBatches('p/1', 'empty', 2);
    await listStockChanges('p/1', 3);

    expect(calls(fetchMock)).toEqual([
      [`${STOCK}/warehouses?includeInactive=true`, 'GET', undefined],
      [`${STOCK}/products/p%2F1`, 'GET', undefined],
      [`${STOCK}/products/p%2F1/batches?state=empty&page=2&limit=10`, 'GET', undefined],
      [`${STOCK}/products/p%2F1/movements?page=3&limit=10`, 'GET', undefined],
    ]);
  });

  it('answers 401 without a staff session, calling nothing', async () => {
    const fetchMock = stubFetch();
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(listStock({ page: 9 })).resolves.toEqual({ ok: false, status: 401 });
    await expect(getProductStock('p9')).resolves.toEqual({ ok: false, status: 401 });
    await expect(listBatches('p9', 'live', 1)).resolves.toEqual({ ok: false, status: 401 });
    await expect(listStockChanges('p9', 1)).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it('searches the packs a delivery can be booked for', async () => {
  const fetchMock = stubFetch();

  await searchPacks('ajwa 500');

  expect(calls(fetchMock)).toEqual([[`${STOCK}/variants?search=ajwa+500`, 'GET', undefined]]);
});

describe('writes', () => {
  it('books a delivery, a correction and a write-off as they are given', async () => {
    const fetchMock = stubFetch();
    const receipt = {
      warehouseId: 'h1',
      variantId: 'v1',
      quantity: 40,
      expiresAt: '2027-01-01T17:59:59.999Z',
      batchCode: 'LOT-7',
      unitCostPoysha: 45050,
      note: null,
    };
    const adjustment = {
      warehouseId: 'h1',
      variantId: 'v1',
      delta: -3,
      reason: 'DAMAGE',
      note: 'Leaked',
    } as const;

    await staffStockApi.receive(CALLER, receipt);
    await staffStockApi.adjust(CALLER, adjustment);
    await staffStockApi.writeOff(CALLER, 'b/1', { reason: 'EXPIRY', note: null });

    expect(calls(fetchMock)).toEqual([
      [`${STOCK}/receipts`, 'POST', JSON.stringify(receipt)],
      [`${STOCK}/adjustments`, 'POST', JSON.stringify(adjustment)],
      [`${STOCK}/batches/b%2F1/write-off`, 'POST', '{"reason":"EXPIRY","note":null}'],
    ]);
  });

  it('sets a level for one pack at one hub, or clears it', async () => {
    const fetchMock = stubFetch();

    await staffStockApi.setLowLevel(CALLER, 'h/1', 'v/1', 12);
    await staffStockApi.setLowLevel(CALLER, 'h1', 'v1', null);

    expect(calls(fetchMock)).toEqual([
      [`${STOCK}/warehouses/h%2F1/variants/v%2F1/low-level`, 'PATCH', '{"reorderLevel":12}'],
      [`${STOCK}/warehouses/h1/variants/v1/low-level`, 'PATCH', '{"reorderLevel":null}'],
    ]);
  });

  it('sets a batch’s cost in poysha, or clears it', async () => {
    const fetchMock = stubFetch();

    await staffStockApi.setBatchCost(CALLER, 'b/1', 45050);
    await staffStockApi.setBatchCost(CALLER, 'b1', null);

    expect(calls(fetchMock)).toEqual([
      [`${STOCK}/batches/b%2F1/cost`, 'PATCH', '{"unitCostPoysha":45050}'],
      [`${STOCK}/batches/b1/cost`, 'PATCH', '{"unitCostPoysha":null}'],
    ]);
  });
});
