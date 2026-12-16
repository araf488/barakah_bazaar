import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../../test/fixtures';

vi.mock('../../session', () => ({ staffCaller: vi.fn() }));

const { listStaffReviews, staffReviewApi } = await import('../api');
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

describe('listStaffReviews', () => {
  it('sends no status for All, 20 to a page', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await listStaffReviews('ALL', 1);

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/reviews?page=1&pageSize=20`, 'GET', undefined],
    ]);
  });

  it('sends the status for a status filter', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await listStaffReviews('PENDING', 2);
    await listStaffReviews('REJECTED', 3);

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/reviews?page=2&pageSize=20&status=PENDING`, 'GET', undefined],
      [`${BASE}/admin/reviews?page=3&pageSize=20&status=REJECTED`, 'GET', undefined],
    ]);
  });

  it('answers 401 without a staff session, calling nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(staffCaller).mockResolvedValue(null);

    await expect(listStaffReviews('ALL', 1)).resolves.toEqual({ ok: false, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('staffReviewApi.moderate', () => {
  it('posts to publish or reject, with the note when there is one and an empty body when not', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await staffReviewApi.moderate(CALLER, 'r/1', 'publish', 'Looks fine');
    await staffReviewApi.moderate(CALLER, 'r2', 'reject', null);
    await staffReviewApi.moderate(CALLER, 'r3', 'reject', 'Spam');

    expect(calls(fetchMock)).toEqual([
      [`${BASE}/admin/reviews/r%2F1/publish`, 'POST', JSON.stringify({ note: 'Looks fine' })],
      [`${BASE}/admin/reviews/r2/reject`, 'POST', JSON.stringify({})],
      [`${BASE}/admin/reviews/r3/reject`, 'POST', JSON.stringify({ note: 'Spam' })],
    ]);
  });

  it('keeps the refusal’s message', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ message: 'This review has already been moderated.' }, 400),
        ),
    );

    await expect(staffReviewApi.moderate(CALLER, 'r1', 'publish', null)).resolves.toEqual({
      ok: false,
      status: 400,
      message: 'This review has already been moderated.',
    });
  });
});
