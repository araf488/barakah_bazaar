import { expect, it, vi } from 'vitest';

vi.mock('../../../lib/admin/session', () => ({ isPortalReady: vi.fn() }));

const { GET } = await import('../ready/route');
const { isPortalReady } = await import('../../../lib/admin/session');

it.each([
  [true, 204],
  [false, 503],
])('answers a portal whose readiness is %s with %i', async (ready, status) => {
  vi.mocked(isPortalReady).mockResolvedValue(ready);

  expect((await GET()).status).toBe(status);
});
