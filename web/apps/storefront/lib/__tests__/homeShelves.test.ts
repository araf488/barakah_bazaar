import { beforeEach, describe, expect, it, vi } from 'vitest';

import { category, page, product } from '../../test/fixtures';

vi.mock('../api/catalog', () => ({ listProducts: vi.fn() }));

const { loadShelves } = await import('../homeShelves');
const { listProducts } = await import('../api/catalog');

const named = (slug: string) => category({ id: `c-${slug}`, slug });
const loaded = (...items: ReturnType<typeof product>[]) => ({
  ok: true as const,
  page: page(items),
});

describe('loadShelves', () => {
  beforeEach(() => {
    vi.mocked(listProducts).mockReset().mockResolvedValue(loaded(product()));
  });

  it('reads five products of each category and keeps the admin’s order', async () => {
    const shelves = await loadShelves([named('dates'), named('doi')]);

    expect(shelves.map((shelf) => shelf.category.slug)).toEqual(['dates', 'doi']);
    expect(vi.mocked(listProducts).mock.calls).toEqual([
      [{ categorySlug: 'dates', limit: 5 }],
      [{ categorySlug: 'doi', limit: 5 }],
    ]);
  });

  it('leaves out a category that is empty or could not be read', async () => {
    vi.mocked(listProducts)
      .mockResolvedValueOnce(loaded())
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce(loaded(product({ id: 'p-fruit' })));

    const shelves = await loadShelves([named('dates'), named('doi'), named('fruit')]);

    expect(shelves).toHaveLength(1);
    expect(shelves[0]?.category.slug).toBe('fruit');
    expect(shelves[0]?.items[0]?.id).toBe('p-fruit');
  });

  it('stops at six shelves, however many categories there are', async () => {
    const shelves = await loadShelves(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(named));

    expect(shelves.map((shelf) => shelf.category.slug)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(listProducts).toHaveBeenCalledTimes(6);
  });
});
