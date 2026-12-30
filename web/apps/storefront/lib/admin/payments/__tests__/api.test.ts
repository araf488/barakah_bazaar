import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { getOrderPayments, listLedger, staffPaymentsApi } = await import('../api');
const { staffCaller } = await import('../../session');

const CALLER = { deviceId: 'd', accessToken: 'staff-at' };
const BASE = 'http://api.internal/api/v1';

beforeEach(() => {
  vi.stubEnv('WEB_INTERNAL_API_BASE_URL', `${BASE}`);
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

describe('reads', () => {
  it('reads one order’s money and the filtered ledger', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await getOrderPayments('o1');
    await listLedger({ page: 1, status: 'PENDING', direction: 'REFUND' });
    await listLedger({ page: 2, refundProgress: 'NEEDS_CHECK' });

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/payments/orders/o1`, 'GET', undefined],
      [
        `${BASE}/admin/payments?page=1&pageSize=25&status=PENDING&direction=REFUND`,
        'GET',
        undefined,
      ],
      [`${BASE}/admin/payments?page=2&pageSize=25&refundProgress=NEEDS_CHECK`, 'GET', undefined],
    ]);
  });

  it('answers 401 without a staff session', async () => {
    vi.mocked(staffCaller).mockResolvedValue(null);
    await expect(getOrderPayments('o1')).resolves.toEqual({ ok: false, status: 401 });
    await expect(listLedger({ page: 1 })).resolves.toEqual({ ok: false, status: 401 });
  });
});

describe('writes', () => {
  it('sends only the fields that were given', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await staffPaymentsApi.collectCash(CALLER, 'o1', null, null);
    await staffPaymentsApi.collectCash(CALLER, 'o1', 5000, 'Rider: Karim');
    await staffPaymentsApi.refund(CALLER, 'o1', null, 'Damaged');
    await staffPaymentsApi.approve(CALLER, 'o1');
    await staffPaymentsApi.resolveClaim(CALLER, 'c1', 'refunded', 'TRX9');
    await staffPaymentsApi.resolveClaim(CALLER, 'c1', 'not-refunded', null);

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/payments/orders/o1/cash`, 'POST', '{}'],
      [
        `${BASE}/admin/payments/orders/o1/cash`,
        'POST',
        JSON.stringify({ amountPoysha: 5000, note: 'Rider: Karim' }),
      ],
      [`${BASE}/admin/payments/orders/o1/refund`, 'POST', JSON.stringify({ reason: 'Damaged' })],
      [`${BASE}/admin/payments/orders/o1/approval`, 'POST', undefined],
      [
        `${BASE}/admin/payments/refund-claims/c1/resolve`,
        'POST',
        JSON.stringify({ outcome: 'refunded', refundTransactionId: 'TRX9' }),
      ],
      [
        `${BASE}/admin/payments/refund-claims/c1/resolve`,
        'POST',
        JSON.stringify({ outcome: 'not-refunded' }),
      ],
    ]);
  });

  it('keeps the refusal’s reason', async () => {
    const message = 'A refund cannot exceed the amount captured.';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ message }, 409)));

    await expect(staffPaymentsApi.refund(CALLER, 'o1', 999999, null)).resolves.toEqual({
      ok: false,
      status: 409,
      message,
    });
  });
});
