import { afterEach, describe, expect, it, vi } from 'vitest';

import { announcedPromotion, jsonResponse } from '../../../test/fixtures';
import { fetchAnnouncedPromotions } from '../announced';

describe('fetchAnnouncedPromotions', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the codes shown to everyone, at most once a minute', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse([announcedPromotion()]));

    await expect(fetchAnnouncedPromotions()).resolves.toEqual([announcedPromotion()]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(/\/api\/v1\/promotions$/);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ next: { revalidate: 60 } });
  });

  it('is empty, not an error, when the API is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));

    await expect(fetchAnnouncedPromotions()).resolves.toEqual([]);
  });
});
