import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse } from '../../../test/fixtures';
import { type DeliveryRate, feeRange, fetchDeliveryRates } from '../rates';

const rate = (feePoysha: number): DeliveryRate => ({
  nameEn: 'Dhaka city',
  nameBn: 'ঢাকা শহর',
  feePoysha,
  freeAbovePoysha: 150000,
});

describe('fetchDeliveryRates', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the public rates, at most every five minutes', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([rate(6000)]));

    await expect(fetchDeliveryRates()).resolves.toEqual([rate(6000)]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(/\/api\/v1\/delivery\/rates$/);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ next: { revalidate: 300 } });
  });

  it('is empty, not an error, when the API is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));

    await expect(fetchDeliveryRates()).resolves.toEqual([]);
  });
});

describe('feeRange', () => {
  it('names the lowest fee and that it depends on the area', () => {
    expect(feeRange([rate(12000), rate(6000), rate(8000)])).toEqual({ lowest: 6000, varies: true });
  });

  it('does not say it varies when every area costs the same', () => {
    expect(feeRange([rate(6000), rate(6000)])).toEqual({ lowest: 6000, varies: false });
  });

  it('has nothing to say without rates', () => {
    expect(feeRange([])).toBeNull();
  });
});
